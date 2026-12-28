import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_HINT_KEY } from "@/lib/sessionHint";
import { useAuth } from "@/store/auth";
import { routes } from "./AppRoutes";

/** The title in `index.html`: Home has no own one. Literal texts here, as the tab shows them. */
const HOME_TITLE = "AdTell — news with a live ad auction";

const noAnswer = () => new Promise<Response>(() => {});
const json = (status: number, body: unknown) =>
	Promise.resolve(
		new Response(JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json" },
		}),
	);

type Answers = Record<string, () => Promise<Response>>;

/** Answers a request by the end of its address; the rest never answers. */
function stubBackend(answers: Answers) {
	vi.stubGlobal(
		"fetch",
		vi.fn((input: RequestInfo | URL) => {
			const url = String(input);
			const key = Object.keys(answers).find((end) => url.endsWith(end));
			return key ? answers[key]() : noAnswer();
		}),
	);
}

function renderAt(path: string, state?: unknown) {
	const router = createMemoryRouter(routes, {
		initialEntries: [{ pathname: path, state }],
	});
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<QueryClientProvider client={client}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	return router;
}

/** The title is set in an effect, so it can come a moment after the text of its page. */
const expectTitle = (title: string) =>
	waitFor(() => expect(document.title).toBe(title));

beforeEach(() => {
	document.title = HOME_TITLE;
	stubBackend({});
	useAuth.setState({ isLoggedIn: false, isLoading: false });
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	localStorage.clear();
	document.title = "";
});

describe("tab title of every page", () => {
	it.each([
		{ path: "/login", h1: "Sign in", title: "Sign in · AdTell" },
		{ path: "/register", h1: "Sign up", title: "Sign up · AdTell" },
		{
			path: "/advertise",
			h1: "Advertise on AdTell",
			title: "Advertise · AdTell",
		},
		{ path: "/about", h1: "About AdTell", title: "About · AdTell" },
		{ path: "/privacy", h1: "Privacy", title: "Privacy · AdTell" },
		{
			path: "/no-such-page",
			h1: "Page not found",
			title: "Page not found · AdTell",
		},
	])("$path: «$title»", async ({ path, h1, title }) => {
		renderAt(path);
		await screen.findByRole("heading", { level: 1, name: h1 });
		await expectTitle(title);
	});

	it.each([
		{ path: "/stats", h1: "Statistics", title: "Statistics · AdTell" },
		{ path: "/ads/mine", h1: "My ads", title: "My ads · AdTell" },
		{ path: "/ads/create", h1: "Create ad", title: "Create ad · AdTell" },
		{ path: "/ads/demo", h1: "Ad Demo", title: "Ad Demo · AdTell" },
	])("$path, signed in: «$title»", async ({ path, h1, title }) => {
		localStorage.setItem(SESSION_HINT_KEY, "1");
		useAuth.setState({ isLoggedIn: true, isLoading: false });
		renderAt(path);
		await screen.findByRole("heading", { level: 1, name: h1 });
		await expectTitle(title);
	});

	it("Home keeps the site's title, also after another page", async () => {
		const router = renderAt("/about");
		await screen.findByRole("heading", { level: 1, name: "About AdTell" });
		await expectTitle("About · AdTell");

		await act(() => router.navigate("/"));
		await screen.findByText("Loading news...");
		await expectTitle(HOME_TITLE);
	});
});

describe("tab title of a story", () => {
	const story = (title?: string) => () =>
		json(200, { url: "https://news.example/a", title, html: "<p>Text</p>" });

	it("opened from the feed: the card's title, already while the text loads", async () => {
		renderAt("/news/a1", { title: "Card title" });
		await expectTitle("Card title · AdTell");
		expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
	});

	it("a direct link: the site's title, then the server's", async () => {
		let answer: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			answer = resolve;
		});
		stubBackend({ "/article/a1": () => gate.then(story("Server title")) });
		renderAt("/news/a1");
		await screen.findByText("Loading…");
		await expectTitle(HOME_TITLE);

		answer();
		await screen.findByRole("heading", { level: 1, name: "Server title" });
		await expectTitle("Server title · AdTell");
	});

	it("a story with no title at all: the same words as its heading", async () => {
		stubBackend({ "/article/a1": story() });
		renderAt("/news/a1");
		await screen.findByRole("heading", { level: 1, name: "Untitled story" });
		await expectTitle("Untitled story · AdTell");
	});

	it("a story that is gone: «Story unavailable», and Home's title comes back", async () => {
		stubBackend({ "/article/a1": () => json(404, { error: "Not Found" }) });
		const router = renderAt("/news/a1");
		await screen.findByRole("heading", { level: 1, name: "Story unavailable" });
		await expectTitle("Story unavailable · AdTell");

		await act(() => router.navigate("/"));
		await screen.findByText("Loading news...");
		await expectTitle(HOME_TITLE);
	});

	it("an error of a story with a known title keeps that title", async () => {
		stubBackend({ "/article/a1": () => json(404, { error: "Not Found" }) });
		renderAt("/news/a1", { title: "Card title" });
		await screen.findByRole("heading", { level: 1, name: "Card title" });
		await expectTitle("Card title · AdTell");
	});

	it("follows the reader from story to story, never the last one's title", async () => {
		stubBackend({ "/article/a1": story("First") });
		const router = renderAt("/news/a1");
		await screen.findByRole("heading", { level: 1, name: "First" });

		await act(() => router.navigate("/news/a2"));
		await screen.findByText("Loading…");
		await expectTitle(HOME_TITLE);

		await act(() => router.navigate("/news/a3", { state: { title: "Third" } }));
		await expectTitle("Third · AdTell");
	});
});
