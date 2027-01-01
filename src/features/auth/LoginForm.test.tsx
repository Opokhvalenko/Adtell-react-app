import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import {
	type InitialEntry,
	MemoryRouter,
	Route,
	Routes,
	useNavigate,
} from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WAKE_UP_TEXT } from "@/components/wakeUpText";
import { COLD_START_HINT_MS } from "@/config/timing";
import { AUTH_ERROR_TEXT } from "@/lib/auth";
import { focusTick } from "@/test/focusTick";
import { AUTH_FIELD_TEXT, LOGIN_TEXT } from "./AuthForm";
import LoginForm from "./LoginForm";

const mockHydrate = vi.fn();
vi.mock("@/store/auth", () => ({
	useAuth: () => ({
		hydrate: mockHydrate,
		showDemoNotice: () => {},
		isLoading: false,
	}),
}));

const mockFetch = vi.fn();
const reply = (status: number, body: unknown) =>
	Promise.resolve(
		new Response(JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json" },
		}),
	);

beforeEach(() => {
	mockFetch.mockReset();
	mockHydrate.mockReset();
	mockHydrate.mockResolvedValue(true);
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

/** Opens /login again with another email, while LoginForm stays on the page. */
function Resend() {
	const navigate = useNavigate();
	return (
		<button
			type="button"
			onClick={() => navigate("/login", { state: { email: "b@example.com" } })}
		>
			resend
		</button>
	);
}

function renderLogin(entry: InitialEntry = "/login") {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
		},
	});

	return render(
		<QueryClientProvider client={queryClient}>
			<MemoryRouter initialEntries={[entry]}>
				<LoginForm />
			</MemoryRouter>
		</QueryClientProvider>,
	);
}

function fillAndSubmit() {
	fireEvent.change(screen.getByRole("textbox", { name: /email/i }), {
		target: { value: "user@example.com" },
	});
	fireEvent.change(screen.getByLabelText("Password", { selector: "input" }), {
		target: { value: "password-123" },
	});
	fireEvent.click(screen.getByRole("button", { name: LOGIN_TEXT.submit }));
}

describe("LoginForm Component", () => {
	it("says Sign in on the rendered page, never Login", () => {
		renderLogin();
		expect(document.body.textContent).not.toMatch(/\blog ?in\b/i);
		expect(screen.getByRole("link", { name: "Sign up" })).toBeInTheDocument();
	});

	it("renders login form", () => {
		renderLogin();

		expect(
			screen.getByRole("heading", { name: LOGIN_TEXT.title }),
		).toBeInTheDocument();
		expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
		expect(
			screen.getByLabelText("Password", { selector: "input" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: LOGIN_TEXT.submit }),
		).toBeInTheDocument();

		expect(screen.getAllByDisplayValue("")).toHaveLength(2);
	});

	it("offers the demo account first, as the main button, then the form", () => {
		renderLogin();

		expect(LOGIN_TEXT.subtitle).toBe(
			"Use the demo account, or sign in with your own.",
		);
		expect(screen.getByText(LOGIN_TEXT.subtitle)).toBeInTheDocument();
		const demo = screen.getByRole("button", { name: LOGIN_TEXT.demo });
		const submit = screen.getByRole("button", { name: LOGIN_TEXT.submit });
		const or = screen.getByText(LOGIN_TEXT.or);
		const order = [demo, or, screen.getByLabelText(/email/i), submit];
		for (const [i, el] of order.slice(1).entries()) {
			expect(
				order[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
		}
		expect(demo).toHaveClass("bg-accent-solid");
		expect(submit).not.toHaveClass("bg-accent-solid");
		// Outside the form: Enter in a field must sign in with it, never open the demo
		expect(demo.closest("form")).toBeNull();
	});

	it("while the demo sign-in runs, its own button says so and the form is locked", async () => {
		mockFetch.mockReturnValue(new Promise(() => {}));
		renderLogin();
		const demo = screen.getByRole("button", { name: LOGIN_TEXT.demo });
		demo.focus();
		fireEvent.click(demo);

		// Locked, but still focused: a `disabled` button would lose the keyboard's place
		await waitFor(() =>
			expect(demo).toHaveTextContent(AUTH_FIELD_TEXT.pending),
		);
		expect(screen.getAllByRole("status")[0]).toHaveTextContent(
			AUTH_FIELD_TEXT.pending,
		);
		expect(demo).toHaveAttribute("aria-disabled", "true");
		expect(demo).toBeEnabled();
		expect(demo).toHaveFocus();
		expect(
			screen.getByRole("button", { name: LOGIN_TEXT.submit }),
		).toBeDisabled();
		expect(screen.getByLabelText(/email/i)).toBeDisabled();
	});

	it("a demo sign-in that lasts says that the server is waking up", () => {
		vi.useFakeTimers();
		try {
			mockFetch.mockReturnValue(new Promise(() => {}));
			renderLogin();
			fireEvent.click(screen.getByRole("button", { name: LOGIN_TEXT.demo }));
			expect(screen.queryByText(WAKE_UP_TEXT)).toBeNull();
			act(() => vi.advanceTimersByTime(COLD_START_HINT_MS));
			expect(screen.getByText(WAKE_UP_TEXT)).toBeVisible();
		} finally {
			vi.useRealTimers();
		}
	});

	it("shows validation errors for empty fields", async () => {
		renderLogin();

		fireEvent.click(screen.getByRole("button", { name: LOGIN_TEXT.submit }));

		await waitFor(() => {
			expect(screen.getByText(/enter a valid email/i)).toBeInTheDocument();
			expect(
				screen.getByText(/password must be at least 8 characters/i),
			).toBeInTheDocument();
		});
	});

	it("shows validation error for invalid email", async () => {
		renderLogin();

		const emailInput = screen.getByRole("textbox", { name: /email/i });
		fireEvent.change(emailInput, { target: { value: "invalid-email" } });

		fireEvent.click(screen.getByRole("button", { name: LOGIN_TEXT.submit }));

		await waitFor(() => {
			expect(screen.getByText(/enter a valid email/i)).toBeInTheDocument();
		});
	});

	it("the demo button signs in without a password and opens the app", async () => {
		mockFetch.mockReturnValueOnce(
			reply(200, { id: "1", email: "demo@example.com" }),
		);
		renderLogin();
		fireEvent.click(screen.getByRole("button", { name: /try the demo/i }));

		// The form only refreshes the session; the route sends the user on (AppRoutes tests)
		await waitFor(() => expect(mockHydrate).toHaveBeenCalled());
		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toBe("/api/auth/demo");
		expect(init.method).toBe("POST");
		// JSON, never a body a cross-site form could send: the server requires it
		expect(init.headers).toEqual({ "Content-Type": "application/json" });
		expect(init.body).toBe("{}");
		expect(mockHydrate).toHaveBeenCalled();
	});

	it("a demo that is not configured says so", async () => {
		mockFetch.mockReturnValueOnce(reply(404, { error: "Not Found" }));
		renderLogin();
		fireEvent.click(screen.getByRole("button", { name: /try the demo/i }));

		// Announced to screen readers, not only shown
		expect(await screen.findByRole("alert")).toHaveTextContent(
			AUTH_ERROR_TEXT.demoUnavailable,
		);
		expect(mockHydrate).not.toHaveBeenCalled();
	});

	it("a sign-in after a failed demo hides the demo's message at once", async () => {
		mockFetch.mockReturnValueOnce(reply(404, { error: "Not Found" }));
		renderLogin();
		fireEvent.click(screen.getByRole("button", { name: LOGIN_TEXT.demo }));
		await screen.findByText(AUTH_ERROR_TEXT.demoUnavailable);

		// The sign-in is still running: the old message must not stay up meanwhile
		mockFetch.mockReturnValueOnce(new Promise(() => {}));
		fillAndSubmit();

		await waitFor(() =>
			expect(screen.queryByText(AUTH_ERROR_TEXT.demoUnavailable)).toBeNull(),
		);
	});

	it.each([
		[401, AUTH_ERROR_TEXT.credentials],
		[429, AUTH_ERROR_TEXT.busy],
	])("a login answered %i shows its own message", async (status, text) => {
		mockFetch.mockReturnValueOnce(
			reply(status, { error: "server text", statusCode: status }),
		);
		renderLogin();
		fillAndSubmit();

		expect(await screen.findByText(text)).toBeInTheDocument();
		expect(screen.queryByText("server text")).toBeNull();
	});

	it("a refusal after the visitor moved on leaves the focus where it is", async () => {
		let refuse = (_: Response) => {};
		mockFetch.mockReturnValueOnce(
			new Promise<Response>((resolve) => {
				refuse = resolve;
			}),
		);
		renderLogin();
		fillAndSubmit();
		await waitFor(() => expect(mockFetch).toHaveBeenCalled());
		const link = screen.getByRole("link", { name: "Sign up" });
		link.focus();
		refuse(await reply(401, {}));
		await screen.findByText(AUTH_ERROR_TEXT.credentials);
		await waitFor(() =>
			expect(
				screen.getByLabelText("Password", { selector: "input" }),
			).toBeEnabled(),
		);
		await focusTick();
		expect(link).toHaveFocus();
	});

	it("keeps the password hidden and the toggle disabled while signing in", async () => {
		mockFetch.mockReturnValue(new Promise(() => {}));
		renderLogin();
		const password = screen.getByLabelText("Password", { selector: "input" });
		const toggle = screen.getByRole("button", { name: "Show password" });
		fireEvent.change(screen.getByLabelText(/email/i), {
			target: { value: "user@example.com" },
		});
		fireEvent.change(password, { target: { value: "secret-123" } });

		fireEvent.click(toggle);
		expect(password).toHaveAttribute("type", "text");
		expect(password).toHaveAttribute("autocomplete", "current-password");

		fireEvent.click(screen.getByRole("button", { name: LOGIN_TEXT.submit }));
		await waitFor(() => expect(toggle).toBeDisabled());
		expect(password).toHaveAttribute("type", "password");
	});

	it("does not start the demo while the visitor's own sign-in runs", async () => {
		mockFetch.mockReturnValue(new Promise(() => {}));
		renderLogin();
		fillAndSubmit();
		const demo = screen.getByRole("button", { name: LOGIN_TEXT.demo });
		await waitFor(() => expect(demo).toHaveAttribute("aria-disabled", "true"));

		// Two sessions would race, and the last cookies would win
		fireEvent.click(demo);
		await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
		expect(mockFetch.mock.calls[0][0]).toBe("/api/auth/login");
	});

	it("a failed demo after a failed sign-in shows the demo's message", async () => {
		mockFetch.mockReturnValueOnce(reply(401, {}));
		renderLogin();
		fillAndSubmit();
		await screen.findByText(AUTH_ERROR_TEXT.credentials);

		mockFetch.mockReturnValueOnce(reply(404, {}));
		fireEvent.click(screen.getByRole("button", { name: LOGIN_TEXT.demo }));
		expect(
			await screen.findByText(AUTH_ERROR_TEXT.demoUnavailable),
		).toBeInTheDocument();
		expect(screen.queryByText(AUTH_ERROR_TEXT.credentials)).toBeNull();
	});

	it("hides the password during the demo sign-in too", async () => {
		mockFetch.mockReturnValue(new Promise(() => {}));
		renderLogin();
		const password = screen.getByLabelText("Password", { selector: "input" });
		fireEvent.click(screen.getByRole("button", { name: "Show password" }));
		expect(password).toHaveAttribute("type", "text");

		fireEvent.click(screen.getByRole("button", { name: /try the demo/i }));
		await waitFor(() => expect(password).toHaveAttribute("type", "password"));
	});

	it("keeps the password hidden after a demo sign-in fails", async () => {
		mockFetch.mockReturnValueOnce(reply(404, {}));
		renderLogin();
		const password = screen.getByLabelText("Password", { selector: "input" });
		const toggle = screen.getByRole("button", { name: "Show password" });
		fireEvent.click(toggle);
		expect(password).toHaveAttribute("type", "text");

		fireEvent.click(screen.getByRole("button", { name: /try the demo/i }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			AUTH_ERROR_TEXT.demoUnavailable,
		);
		await waitFor(() => expect(toggle).toBeEnabled());
		expect(password).toHaveAttribute("type", "password");
		expect(toggle).toHaveAttribute("aria-pressed", "false");

		// Shown again by a new press
		fireEvent.click(toggle);
		expect(password).toHaveAttribute("type", "text");
	});

	it("explains the detour only when a page is waiting", () => {
		renderLogin({
			pathname: "/login",
			state: { from: { pathname: "/stats" } },
		});
		expect(screen.getByText(LOGIN_TEXT.continueNotice)).toBeInTheDocument();
	});

	it("shows no detour notice on a plain visit", () => {
		renderLogin();
		expect(screen.queryByText(LOGIN_TEXT.continueNotice)).toBeNull();
	});

	it("says so when the server does not confirm the new session", async () => {
		mockHydrate.mockResolvedValue(false);
		mockFetch.mockReturnValueOnce(reply(200, { id: "1" }));
		renderLogin();
		fireEvent.click(screen.getByRole("button", { name: /try the demo/i }));

		expect(
			await screen.findByText(AUTH_ERROR_TEXT.sessionUnconfirmed),
		).toBeInTheDocument();
	});

	describe("an email sent from Sign up", () => {
		const emailInput = () => screen.getByLabelText(/email/i);
		const passwordInput = () =>
			screen.getByLabelText("Password", { selector: "input" });

		it("is filled in and Password has focus", async () => {
			renderLogin({ pathname: "/login", state: { email: "a@example.com" } });
			expect(emailInput()).toHaveValue("a@example.com");
			await waitFor(() => expect(passwordInput()).toHaveFocus());
		});

		it("still explains the detour when a page is waiting", () => {
			renderLogin({
				pathname: "/login",
				state: { from: { pathname: "/stats" }, email: "a@example.com" },
			});
			expect(emailInput()).toHaveValue("a@example.com");
			expect(screen.getByText(LOGIN_TEXT.continueNotice)).toBeInTheDocument();
		});

		it("does not make an unsafe saved page look like a detour", () => {
			renderLogin({
				pathname: "/login",
				state: { from: "//evil.example", email: "a@example.com" },
			});
			expect(emailInput()).toHaveValue("a@example.com");
			expect(screen.queryByText(LOGIN_TEXT.continueNotice)).toBeNull();
		});

		it.each([
			["not an email", { email: "not-an-email" }],
			["not a string", { email: 42 }],
			["no state", null],
		])("is ignored when it is %s: empty field, no focus", async (_, state) => {
			renderLogin({ pathname: "/login", state });
			expect(emailInput()).toHaveValue("");
			await focusTick();
			expect(passwordInput()).not.toHaveFocus();
		});

		it("is replaced when the same page gets a new one", async () => {
			render(
				<MemoryRouter
					initialEntries={[
						{ pathname: "/login", state: { email: "a@example.com" } },
					]}
				>
					<Routes>
						<Route
							path="/login"
							element={
								<>
									<LoginForm />
									<Resend />
								</>
							}
						/>
					</Routes>
				</MemoryRouter>,
			);
			expect(emailInput()).toHaveValue("a@example.com");
			fireEvent.click(screen.getByRole("button", { name: "resend" }));
			expect(emailInput()).toHaveValue("b@example.com");
			await waitFor(() => expect(passwordInput()).toHaveFocus());
		});
	});
});
