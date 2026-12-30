import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { StrictMode, useEffect, useState } from "react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_HINT_KEY } from "@/lib/sessionHint";
import { useAuth } from "@/store/auth";
import { routes } from "./AppRoutes";

// The guard is what is tested here, not the stats page (it has its own tests)
vi.mock("@/features/stats/StatsPage", () => ({
	default: function LateTitle() {
		// The title comes after the page, as on a page that loads its data first
		const [shown, setShown] = useState(false);
		useEffect(() => {
			const timer = setTimeout(() => setShown(true), 20);
			return () => clearTimeout(timer);
		}, []);
		return shown ? <h1 tabIndex={-1}>Stats page</h1> : null;
	},
}));

const ME = { id: "u1", email: "user@example.com" };
const RETRYING = "Trying again… This can take up to a minute.";

/** What `/me` answers; the rest of the backend never does. The refresh is refused. */
let answerMe: () => Promise<Response>;
const askMe = vi.fn(() => answerMe());
/** Answers the demo sign-in, which waits for it. */
let answerDemo: (res: Response) => void;
const status = (code: number, body: unknown = {}) =>
	Promise.resolve(new Response(JSON.stringify(body), { status: code }));

function renderAt(path: string) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	return router;
}

const title = (name: string) =>
	screen.findByRole("heading", { level: 1, name });
const tryAgain = () => screen.getByRole("button", { name: "Try again" });

beforeEach(() => {
	localStorage.setItem(SESSION_HINT_KEY, "1");
	useAuth.setState({
		isLoggedIn: false,
		isLoading: true,
		userId: null,
		sessionUnknown: false,
	});
	askMe.mockClear();
	answerMe = () => status(503);
	vi.stubGlobal(
		"fetch",
		vi.fn((input: RequestInfo | URL) => {
			const url = String(input);
			if (url.endsWith("/auth/me")) return askMe();
			if (url.endsWith("/auth/refresh")) return status(401);
			if (url.endsWith("/auth/demo")) {
				return new Promise<Response>((resolve) => {
					answerDemo = resolve;
				});
			}
			return new Promise<Response>(() => {});
		}),
	);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	localStorage.clear();
	document.title = "";
});

/** The next `/me` waits; the returned function answers it. */
function holdMe() {
	let answer: (res: Response) => void = () => {};
	answerMe = () =>
		new Promise((resolve) => {
			answer = resolve;
		});
	return (res: Response) => act(async () => answer(res));
}

describe("a page that needs sign-in, when the server does not say who is signed in", () => {
	// First here: effects run twice again only when the page's code is loaded for the first time
	it("the opened page's title gets focus in StrictMode too, where effects run twice", async () => {
		const router = createMemoryRouter(routes, { initialEntries: ["/stats"] });
		render(
			<StrictMode>
				<QueryClientProvider client={new QueryClient()}>
					<RouterProvider router={router} />
				</QueryClientProvider>
			</StrictMode>,
		);
		await title("Server unavailable");
		await waitFor(() =>
			expect(tryAgain()).not.toHaveAttribute("aria-disabled"),
		);
		answerMe = () => status(200, ME);
		tryAgain().focus();
		fireEvent.click(tryAgain());
		await waitFor(async () => expect(await title("Stats page")).toHaveFocus());
	});

	it.each(["/stats", "/ads/mine", "/ads/create", "/ads/demo"])(
		"%s: says the server is unavailable and stays at its address",
		async (path) => {
			const router = renderAt(path);
			await title("Server unavailable");
			expect(tryAgain()).toBeEnabled();
			expect(router.state.location.pathname).toBe(path);
			await waitFor(() =>
				expect(document.title).toBe("Server unavailable · AdTell"),
			);
		},
	);

	it("a guest with no session goes to sign in, and /me is not asked", async () => {
		localStorage.clear();
		const router = renderAt("/stats");
		await title("Sign in");
		expect(router.state.location.pathname).toBe("/login");
		expect(askMe).not.toHaveBeenCalled();
	});

	it("/login still shows its form", async () => {
		renderAt("/login");
		await title("Sign in");
	});

	it("«Try again»: the button keeps focus, a second press sends nothing, then the page opens", async () => {
		renderAt("/stats");
		await title("Server unavailable");
		const answer = holdMe();
		tryAgain().focus();
		fireEvent.click(tryAgain());
		await screen.findByText(RETRYING);
		fireEvent.click(tryAgain());
		expect(askMe).toHaveBeenCalledTimes(2);
		expect(tryAgain()).toHaveFocus();
		expect(tryAgain()).toHaveAttribute("aria-disabled", "true");

		await answer(await status(200, ME));
		await waitFor(async () => expect(await title("Stats page")).toHaveFocus());
	});

	it("a retry that fails keeps the screen and can be repeated", async () => {
		renderAt("/stats");
		await title("Server unavailable");
		tryAgain().focus();
		fireEvent.click(tryAgain());
		await waitFor(() => expect(askMe).toHaveBeenCalledTimes(2));
		await waitFor(() =>
			expect(tryAgain()).not.toHaveAttribute("aria-disabled"),
		);
		expect(screen.queryByText(RETRYING)).toBeNull();
		expect(tryAgain()).toHaveFocus();
		fireEvent.click(tryAgain());
		await waitFor(() => expect(askMe).toHaveBeenCalledTimes(3));
	});

	it("with no network the text says so, and changes back when the network returns", async () => {
		const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
		renderAt("/stats");
		await title("Server unavailable");
		const text = screen.getByRole("alert");
		await waitFor(() =>
			expect(text).toHaveTextContent(
				/^You are offline\. Try again when the connection is back\.$/,
			),
		);
		const answer = holdMe();
		fireEvent.click(tryAgain());
		expect(text).toHaveTextContent(RETRYING);
		expect(text.querySelector(".animate-spin")).not.toBeNull();
		await answer(await status(503));
		await waitFor(() => expect(text).toHaveTextContent(/^You are offline\./));
		expect(text.querySelector(".animate-spin")).toBeNull();

		onLine.mockReturnValue(true);
		act(() => {
			window.dispatchEvent(new Event("online"));
		});
		expect(text).toHaveTextContent(
			/^Could not check your session\. The server may be asleep, or you are offline\.$/,
		);
	});

	it("focus the reader moved during the retry stays there", async () => {
		renderAt("/stats");
		await title("Server unavailable");
		const answer = holdMe();
		fireEvent.click(tryAgain());
		const home = screen.getAllByRole("link")[0];
		home.focus();
		await answer(await status(200, ME));
		await title("Stats page");
		expect(home).toHaveFocus();
	});

	// A sign-in started now would race with the check: its late 401 ends the new session too
	it("no way to sign in while it retries; a failure brings the header's buttons back", async () => {
		const router = renderAt("/stats");
		await title("Server unavailable");
		const demo = () => screen.queryAllByRole("button", { name: /demo/i });
		const signIn = () => screen.queryAllByRole("link", { name: "Sign in" });
		expect(demo()).not.toHaveLength(0);
		expect(signIn()).not.toHaveLength(0);
		const answer = holdMe();
		fireEvent.click(tryAgain());
		await screen.findByText(RETRYING);
		expect(demo()).toHaveLength(0);
		expect(signIn()).toHaveLength(0);
		await act(() => router.navigate("/login"));
		expect(screen.queryByLabelText("Email")).toBeNull();

		await answer(await status(503));
		expect(await screen.findByLabelText("Email")).toBeVisible();
		expect(signIn()).not.toHaveLength(0);
	});

	it("another such page opened while it retries waits for the same check", async () => {
		const router = renderAt("/stats");
		await title("Server unavailable");
		holdMe();
		fireEvent.click(tryAgain());
		await act(() => router.navigate("/ads/demo"));
		expect(await screen.findByText(RETRYING)).toBeVisible();
		fireEvent.click(tryAgain());
		expect(askMe).toHaveBeenCalledTimes(2);
	});

	describe("opened from a public page where the check had failed", () => {
		async function openedHome() {
			const router = renderAt("/");
			await waitFor(() => expect(useAuth.getState().sessionUnknown).toBe(true));
			expect(askMe).toHaveBeenCalledTimes(1);
			return router;
		}

		it("asks again by itself: the server is back, the page opens with focus on its title", async () => {
			const router = await openedHome();
			answerMe = () => status(200, ME);
			await act(() => router.navigate("/stats"));
			await waitFor(async () =>
				expect(await title("Stats page")).toHaveFocus(),
			);
			expect(askMe).toHaveBeenCalledTimes(2);
		});

		it("no way to sign in while it asks, and focus stays on the title", async () => {
			const router = await openedHome();
			const answer = holdMe();
			await act(() => router.navigate("/stats"));
			expect(await screen.findByText(RETRYING)).toBeVisible();
			expect(screen.queryAllByRole("button", { name: /demo/i })).toEqual([]);
			expect(screen.queryAllByRole("link", { name: "Sign in" })).toEqual([]);
			expect(await title("Server unavailable")).toHaveFocus();
			await answer(await status(503));
			expect(await title("Server unavailable")).toHaveFocus();
		});

		it("left and opened again while it asks: waits for the same request", async () => {
			const router = await openedHome();
			holdMe();
			await act(() => router.navigate("/stats"));
			await act(() => router.navigate("/"));
			await act(() => router.navigate("/stats"));
			expect(await screen.findByText(RETRYING)).toBeVisible();
			expect(askMe).toHaveBeenCalledTimes(2);
		});

		// A late 401 to the old session would clear the cookies the sign-in has just set
		describe("while a demo sign-in runs", () => {
			async function openedStatsDuringDemo() {
				const router = await openedHome();
				fireEvent.click(screen.getAllByRole("button", { name: /demo/i })[0]);
				await act(() => router.navigate("/stats"));
				await title("Server unavailable");
				expect(askMe).toHaveBeenCalledTimes(1);
				answerMe = () => status(200, ME);
				return router;
			}

			it("asks nothing; the sign-in works and the page opens", async () => {
				await openedStatsDuringDemo();
				await act(async () => answerDemo(await status(200)));
				await title("Stats page");
				expect(askMe).toHaveBeenCalledTimes(2);
			});

			it("asks nothing; the sign-in fails, and the next opening asks again", async () => {
				const router = await openedStatsDuringDemo();
				await act(async () => answerDemo(await status(503)));
				expect(tryAgain()).not.toHaveAttribute("aria-disabled");
				expect(askMe).toHaveBeenCalledTimes(1);
				await act(() => router.navigate("/"));
				await act(() => router.navigate("/stats"));
				await title("Stats page");
				expect(askMe).toHaveBeenCalledTimes(2);
			});
		});

		it("the server is still silent: one more request only, then «Try again»", async () => {
			const router = await openedHome();
			await act(() => router.navigate("/stats"));
			await waitFor(() => expect(useAuth.getState().isLoading).toBe(false));
			expect(tryAgain()).not.toHaveAttribute("aria-disabled");
			// Time for a loop to show itself
			await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
			expect(askMe).toHaveBeenCalledTimes(2);
		});
	});

	it("a check that fails while the page waits for it is not repeated", async () => {
		const answer = holdMe();
		const router = renderAt("/");
		await act(() => router.navigate("/stats"));
		await answer(await status(503));
		await title("Server unavailable");
		await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
		expect(askMe).toHaveBeenCalledTimes(1);
		expect(tryAgain()).not.toHaveAttribute("aria-disabled");
	});

	it("opened by its address: one request, not two", async () => {
		renderAt("/stats");
		await title("Server unavailable");
		await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
		expect(askMe).toHaveBeenCalledTimes(1);
	});

	it("«Try again» answered 401: the sign-in page, which knows the way back", async () => {
		const router = renderAt("/stats");
		await title("Server unavailable");
		answerMe = () => status(401);
		fireEvent.click(tryAgain());
		await title("Sign in");
		expect(router.state.location.state).toMatchObject({
			from: { pathname: "/stats" },
		});
	});

	it("signing out in another tab: the sign-in page", async () => {
		renderAt("/stats");
		await title("Server unavailable");
		localStorage.removeItem(SESSION_HINT_KEY);
		act(() => {
			window.dispatchEvent(
				new StorageEvent("storage", {
					key: SESSION_HINT_KEY,
					newValue: null,
					storageArea: localStorage,
				}),
			);
		});
		await title("Sign in");
	});
});
