import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WAKE_UP_TEXT } from "@/components/WakeUpNotice";
import { SLOW_REQUEST_MS } from "@/config/timing";
import { useAuth } from "@/store/auth";
import Feed, { FEED_TEXT } from "./Feed";

const mockFetch = vi.fn();
const reply = (status: number, body: unknown) =>
	Promise.resolve(
		new Response(JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json" },
		}),
	);
const FEED = {
	title: "Feed",
	cursor: null,
	items: [
		{ id: "a1", title: "First story", link: "https://x/1", createdAt: "08.12" },
	],
};

function renderFeed() {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter>
				<Feed />
			</MemoryRouter>
		</QueryClientProvider>,
	);
}

beforeEach(() => {
	mockFetch.mockReset();
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("Feed states", () => {
	it("loading: explains the wait only once the request is slow", () => {
		vi.useFakeTimers();
		mockFetch.mockReturnValue(new Promise(() => {}));
		renderFeed();

		expect(screen.getByText("Loading news...")).toBeInTheDocument();
		expect(screen.queryByText(WAKE_UP_TEXT)).not.toBeInTheDocument();

		act(() => vi.advanceTimersByTime(SLOW_REQUEST_MS));
		expect(screen.getByText(WAKE_UP_TEXT)).toBeInTheDocument();
	});

	it("loading: the notice goes away when the feed arrives", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		let answer: (r: Response) => void = () => {};
		mockFetch.mockReturnValueOnce(
			new Promise<Response>((resolve) => {
				answer = resolve;
			}),
		);
		renderFeed();
		act(() => vi.advanceTimersByTime(SLOW_REQUEST_MS));
		expect(screen.getByText(WAKE_UP_TEXT)).toBeInTheDocument();

		answer(
			new Response(JSON.stringify(FEED), {
				status: 200,
				headers: { "content-type": "application/json" },
			}),
		);

		expect(await screen.findByText("First story")).toBeInTheDocument();
		expect(screen.queryByText(WAKE_UP_TEXT)).not.toBeInTheDocument();
	});

	it("error: offers a retry that loads the feed", async () => {
		mockFetch
			.mockReturnValueOnce(reply(503, { error: "unavailable" }))
			.mockReturnValueOnce(reply(200, FEED));
		renderFeed();

		fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

		expect(await screen.findByText("First story")).toBeInTheDocument();
	});

	it("empty: says there is nothing yet", async () => {
		mockFetch.mockReturnValueOnce(reply(200, { ...FEED, items: [] }));
		renderFeed();
		expect(await screen.findByText("Nothing here yet")).toBeInTheDocument();
	});

	it("success: lists the stories without the wake-up notice", async () => {
		mockFetch.mockReturnValueOnce(reply(200, FEED));
		renderFeed();
		expect(await screen.findByText("First story")).toBeInTheDocument();
		expect(screen.queryByText(WAKE_UP_TEXT)).not.toBeInTheDocument();
	});
});

describe("Feed for guests and members", () => {
	it("a guest is told that articles need an account", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		mockFetch.mockReturnValueOnce(reply(200, FEED));
		renderFeed();

		expect(await screen.findByText("First story")).toBeInTheDocument();
		expect(screen.getByText(FEED_TEXT.guestNote)).toBeInTheDocument();
		expect(screen.getByText(FEED_TEXT.guestAction)).toBeInTheDocument();
		expect(screen.queryByText(FEED_TEXT.memberAction)).toBeNull();
		expect(
			screen.getByRole("link", { name: FEED_TEXT.guestSignIn }),
		).toHaveAttribute("href", "/login");
	});

	it("a signed-in reader sees no sign-in note", async () => {
		useAuth.setState({ isLoggedIn: true, isLoading: false });
		mockFetch.mockReturnValueOnce(reply(200, FEED));
		renderFeed();

		expect(await screen.findByText("First story")).toBeInTheDocument();
		expect(screen.getByText(FEED_TEXT.memberAction)).toBeInTheDocument();
		expect(screen.queryByText(FEED_TEXT.guestNote)).toBeNull();
	});

	it("while the session is checked, cards keep the neutral label", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: true });
		mockFetch.mockReturnValueOnce(reply(200, FEED));
		renderFeed();

		expect(await screen.findByText("First story")).toBeInTheDocument();
		expect(screen.getByText(FEED_TEXT.memberAction)).toBeInTheDocument();
		expect(screen.queryByText(FEED_TEXT.guestNote)).toBeNull();
	});
});

describe("Feed card", () => {
	it("shows the source and a readable date, not the raw Date string", async () => {
		useAuth.setState({ isLoading: false, isLoggedIn: true });
		mockFetch.mockImplementation(() =>
			reply(200, {
				...FEED,
				items: [
					{
						id: "a2",
						title: "Dated story",
						link: "https://www.example.org/post/2",
						createdAt:
							"Sun Oct 05 2025 20:04:34 GMT+0000 (Coordinated Universal Time)",
					},
				],
			}),
		);
		renderFeed();

		expect(await screen.findByText("Dated story")).toBeInTheDocument();
		expect(screen.getByText("example.org")).toBeInTheDocument();
		const time = screen.getByText("5 Oct 2025, 20:04");
		expect(time.tagName).toBe("TIME");
		expect(time).toHaveAttribute("datetime", "2025-10-05T20:04:34.000Z");
		expect(screen.queryByText(/GMT/)).toBeNull();
	});

	it("says the date is unknown when the API sends none", async () => {
		useAuth.setState({ isLoading: false, isLoggedIn: true });
		mockFetch.mockImplementation(() =>
			reply(200, {
				...FEED,
				items: [{ id: "a3", title: "Undated", link: "https://x.dev/3" }],
			}),
		);
		renderFeed();

		expect(await screen.findByText("Undated")).toBeInTheDocument();
		expect(screen.getByText("Date unknown")).toBeInTheDocument();
	});
});
