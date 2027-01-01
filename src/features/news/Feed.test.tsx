import {
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INLINE_SLOT_ID, SIDEBARS_QUERY } from "@/components/ads/placements";
import { LOAD_ERROR_TEXT } from "@/components/loadErrorText";
import { OFFLINE_TEXT } from "@/components/wakeUpText";
import { COLD_START_HINT_MS } from "@/config/timing";
import { markAdsBooted, resetAdsBootForTests } from "@/lib/ads/boot";
import { useAuth } from "@/store/auth";
import { withTimeZone } from "@/test/withTimeZone";
import Feed, { storyCount } from "./Feed";
import { FEED_TEXT } from "./feedText";

const WAKE_UP_TEXT = FEED_TEXT.wakeUp;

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

function renderFeed(extra?: ReactNode) {
	// `useFeed` sets its own retry (one more try for a failing server); only the wait is dropped
	const client = new QueryClient({
		defaultOptions: { queries: { retryDelay: 0 } },
	});
	const view = render(
		<QueryClientProvider client={client}>
			<MemoryRouter>
				<Feed />
				{extra}
			</MemoryRouter>
		</QueryClientProvider>,
	);
	return { ...view, client };
}

beforeEach(() => {
	mockFetch.mockReset();
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
	// Global state: a test that goes offline must not leave the next one offline
	onlineManager.setOnline(true);
});

describe("Feed states", () => {
	it("loading: explains a cold start only after COLD_START_HINT_MS", () => {
		vi.useFakeTimers();
		mockFetch.mockReturnValue(new Promise(() => {}));
		renderFeed();

		expect(screen.getByText("Loading news...")).toBeInTheDocument();
		// The live region is there, empty, before the text: screen readers announce a change,
		// not a region that appears with its text already in it
		const region = document.querySelector('output[aria-live="polite"]');
		expect(region).toBeEmptyDOMElement();
		// aria-busy on an ancestor would hold the announcement back
		expect(region?.closest('[aria-busy="true"]')).toBeNull();

		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS - 1));
		expect(screen.queryByText(WAKE_UP_TEXT)).not.toBeInTheDocument();

		act(() => vi.advanceTimersByTime(1));
		expect(region).toHaveTextContent(WAKE_UP_TEXT);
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
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS));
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

	it("loading offline: the skeleton says offline, not an empty feed; one request once back", async () => {
		mockFetch.mockImplementation(() => reply(200, FEED));
		onlineManager.setOnline(false);
		renderFeed();

		expect(screen.getByText("Loading news...")).toBeInTheDocument();
		expect(screen.getByText(OFFLINE_TEXT)).toBeInTheDocument();
		expect(screen.queryByText("Nothing here yet")).not.toBeInTheDocument();
		expect(mockFetch).not.toHaveBeenCalled();

		act(() => onlineManager.setOnline(true));
		expect(await screen.findByText("First story")).toBeInTheDocument();
		expect(screen.queryByText(OFFLINE_TEXT)).not.toBeInTheDocument();
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it("error: offers a retry that loads the feed", async () => {
		mockFetch
			.mockReturnValueOnce(reply(503, { error: "unavailable" }))
			.mockReturnValueOnce(reply(503, { error: "unavailable" }))
			.mockReturnValueOnce(reply(200, FEED));
		renderFeed();

		fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

		expect(await screen.findByText("First story")).toBeInTheDocument();
	});

	it("error from a server that did not answer: says it may be waking up", async () => {
		mockFetch.mockReturnValue(reply(503, { error: "unavailable" }));
		renderFeed();

		expect(await screen.findByText(FEED_TEXT.errorBody)).toBeInTheDocument();
		expect(screen.queryByText(FEED_TEXT.malformedBody)).not.toBeInTheDocument();
	});

	it("error from an answer of the wrong shape: says it could not be read, asks once, Try again loads", async () => {
		mockFetch
			.mockReturnValueOnce(reply(200, { items: "x" }))
			.mockReturnValueOnce(reply(200, FEED));
		renderFeed();

		expect(
			await screen.findByText(
				"The news server sent an answer we could not read. Try again in a moment.",
			),
		).toBeInTheDocument();
		expect(screen.queryByText(FEED_TEXT.errorBody)).not.toBeInTheDocument();
		expect(mockFetch).toHaveBeenCalledTimes(1);

		fireEvent.click(screen.getByRole("button", { name: "Try again" }));

		expect(await screen.findByText("First story")).toBeInTheDocument();
	});

	it("offline with stories on screen: a refresh waits quietly, no offline line", async () => {
		mockFetch.mockImplementation(() => reply(200, FEED));
		const view = renderFeed();
		expect(await screen.findByText("First story")).toBeInTheDocument();

		onlineManager.setOnline(false);
		await act(() => view.client.refetchQueries());
		expect(screen.getByText("First story")).toBeInTheDocument();
		expect(screen.queryByText(OFFLINE_TEXT)).not.toBeInTheDocument();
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

describe("Feed «Try again»", () => {
	/** Long enough for a request or a focus change that must not happen to show up. */
	const SETTLE_MS = 50;
	const settle = () =>
		act(async () => {
			await new Promise((r) => setTimeout(r, SETTLE_MS));
		});
	const failTwice = () =>
		// The first try and the hook's own retry
		mockFetch
			.mockReturnValueOnce(reply(503, { error: "unavailable" }))
			.mockReturnValueOnce(reply(503, { error: "unavailable" }));
	/** The next request waits until the returned function answers it. */
	function holdNext(): (answer: Promise<Response>) => void {
		let answer: (r: Promise<Response>) => void = () => {};
		mockFetch.mockReturnValueOnce(
			new Promise<Response>((resolve) => {
				answer = resolve;
			}),
		);
		return answer;
	}
	const retryButton = () =>
		screen.findByRole("button", { name: LOAD_ERROR_TEXT.retry });

	it("keeps the error box and the focused button, ignores a second press, then focuses the page title", async () => {
		failTwice();
		const answer = holdNext();
		renderFeed();
		const button = await retryButton();
		button.focus();
		fireEvent.click(button);

		expect(
			await screen.findByText(LOAD_ERROR_TEXT.retrying),
		).toBeInTheDocument();
		expect(screen.getByRole("alert")).toHaveTextContent(
			LOAD_ERROR_TEXT.retrying,
		);
		expect(screen.queryByText(FEED_TEXT.errorBody)).not.toBeInTheDocument();
		expect(button).toHaveAttribute("aria-disabled", "true");
		expect(button).toHaveFocus();

		fireEvent.click(button);
		await settle();
		expect(await retryButton()).toBe(button);
		expect(button).toHaveFocus();
		expect(mockFetch).toHaveBeenCalledTimes(3);

		answer(reply(200, FEED));
		expect(await screen.findByText("First story")).toBeInTheDocument();
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { level: 1, name: FEED_TEXT.title }),
			).toHaveFocus(),
		);
		expect(mockFetch).toHaveBeenCalledTimes(3);
	});

	it("focus the reader moved elsewhere during the retry stays there", async () => {
		failTwice();
		const answer = holdNext();
		renderFeed(<button type="button">Elsewhere</button>);
		const button = await retryButton();
		button.focus();
		fireEvent.click(button);
		await screen.findByText(LOAD_ERROR_TEXT.retrying);
		const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
		elsewhere.focus();

		answer(reply(200, FEED));
		expect(await screen.findByText("First story")).toBeInTheDocument();
		await settle();
		expect(elsewhere).toHaveFocus();
	});

	it("a failed retry shows the new error, the same button active and focused; the next press loads", async () => {
		failTwice()
			.mockReturnValueOnce(reply(200, { items: "x" }))
			.mockReturnValueOnce(reply(200, FEED));
		renderFeed();
		const button = await retryButton();
		button.focus();
		fireEvent.click(button);

		expect(
			await screen.findByText(FEED_TEXT.malformedBody),
		).toBeInTheDocument();
		await settle();
		expect(await retryButton()).toBe(button);
		expect(button).not.toHaveAttribute("aria-disabled");
		expect(button).toHaveFocus();

		fireEvent.click(button);
		expect(await screen.findByText("First story")).toBeInTheDocument();
	});

	it("offline: the box says offline, sends nothing, and asks once when the network is back", async () => {
		failTwice().mockReturnValueOnce(reply(200, FEED));
		renderFeed();
		const button = await retryButton();
		button.focus();

		act(() => onlineManager.setOnline(false));
		fireEvent.click(button);
		expect(await screen.findByText(OFFLINE_TEXT)).toBeInTheDocument();
		expect(
			screen.queryByText(LOAD_ERROR_TEXT.retrying),
		).not.toBeInTheDocument();
		expect(await retryButton()).toBe(button);
		expect(button).toHaveAttribute("aria-disabled", "true");
		expect(button).toHaveFocus();
		fireEvent.click(button);
		await settle();
		expect(mockFetch).toHaveBeenCalledTimes(2);

		act(() => onlineManager.setOnline(true));
		expect(await screen.findByText("First story")).toBeInTheDocument();
		await waitFor(() =>
			expect(screen.getByRole("heading", { level: 1 })).toHaveFocus(),
		);
		expect(mockFetch).toHaveBeenCalledTimes(3);
	});
});

describe("Feed after a failed refresh", () => {
	const failure = () => reply(503, { error: "unavailable" });
	const story = () => screen.queryByText("First story");
	const line = () => screen.queryByText(FEED_TEXT.refreshFailed);
	const retryButton = () =>
		screen.getByRole("button", { name: FEED_TEXT.retry });
	const title = () => screen.getByRole("heading", { level: 1 });
	const spinner = () =>
		screen.getByRole("alert").querySelector(".animate-spin");

	/** A loaded feed whose next refresh failed. */
	async function openFailed(feed: unknown = FEED) {
		mockFetch.mockImplementation(() => reply(200, feed));
		const view = renderFeed();
		await screen.findByTestId("feed-count");
		mockFetch.mockImplementation(failure);
		await act(() => view.client.refetchQueries());
		await screen.findByText(FEED_TEXT.refreshFailed);
		mockFetch.mockClear();
		return view;
	}
	/** Every request from now on waits for the returned function. */
	function hold(): (answer: Promise<Response>) => void {
		let answer: (r: Promise<Response>) => void = () => {};
		const held = new Promise<Response>((resolve) => {
			answer = resolve;
		});
		mockFetch.mockImplementation(() => held);
		return answer;
	}

	it("keeps the stories and says they may be out of date, without the error screen", async () => {
		await openFailed();

		expect(story()).toBeInTheDocument();
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Could not refresh the news. These stories may be out of date.",
		);
		expect(title()).toHaveTextContent(FEED_TEXT.title);
		expect(screen.queryByText(FEED_TEXT.errorTitle)).toBeNull();
	});

	it("«Try again» keeps the stories while it runs, ignores a second press, then the line goes and focus moves to the title without a scroll", async () => {
		await openFailed();
		const answer = hold();
		const focus = vi.spyOn(title(), "focus");
		const button = retryButton();
		button.focus();
		fireEvent.click(button);
		fireEvent.click(button);

		expect(await screen.findByText(FEED_TEXT.retrying)).toBeInTheDocument();
		expect(spinner()).not.toBeNull();
		expect(story()).toBeInTheDocument();
		expect(retryButton()).toBe(button);
		expect(button).toHaveAttribute("aria-disabled", "true");
		expect(button).toHaveFocus();
		fireEvent.click(button);

		answer(reply(200, FEED));
		await waitFor(() => expect(title()).toHaveFocus());
		expect(focus).toHaveBeenCalledWith({ preventScroll: true });
		expect(screen.queryByRole("alert")).toBeNull();
		expect(button).not.toBeInTheDocument();
		expect(story()).toBeInTheDocument();
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it("a retry that fails too brings the line back, with the same button active and focused", async () => {
		await openFailed();
		const button = retryButton();
		button.focus();
		fireEvent.click(button);
		expect(await screen.findByText(FEED_TEXT.retrying)).toBeInTheDocument();

		await waitFor(() => expect(line()).toBeInTheDocument());
		expect(story()).toBeInTheDocument();
		expect(retryButton()).toBe(button);
		expect(button).not.toHaveAttribute("aria-disabled");
		expect(button).toHaveFocus();
	});

	it("offline: the line says so, sends nothing, and asks once when the network is back", async () => {
		await openFailed();
		mockFetch.mockImplementation(() => reply(200, FEED));
		act(() => onlineManager.setOnline(false));
		fireEvent.click(retryButton());

		expect(
			await screen.findByText(FEED_TEXT.refreshOffline),
		).toBeInTheDocument();
		expect(screen.queryByText(OFFLINE_TEXT)).toBeNull();
		expect(spinner()).toBeNull();
		expect(story()).toBeInTheDocument();
		expect(retryButton()).toHaveAttribute("aria-disabled", "true");
		expect(mockFetch).not.toHaveBeenCalled();

		act(() => onlineManager.setOnline(true));
		await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it("a refresh that starts by itself after a failed one shows as running, and a press does not start it again", async () => {
		const { client } = await openFailed();
		const answer = hold();
		act(() => void client.refetchQueries());

		expect(await screen.findByText(FEED_TEXT.retrying)).toBeInTheDocument();
		fireEvent.click(retryButton());
		answer(reply(200, FEED));
		await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it("a refresh that started by itself succeeds: focus on the button moves to the title without a scroll", async () => {
		const { client } = await openFailed();
		const focus = vi.spyOn(title(), "focus");
		retryButton().focus();
		mockFetch.mockImplementation(() => reply(200, FEED));
		await act(() => client.refetchQueries());

		await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
		expect(title()).toHaveFocus();
		expect(focus).toHaveBeenCalledWith({ preventScroll: true });
	});

	it("a refresh that started by itself succeeds: with no focus on the button, the title does not take it", async () => {
		const { client } = await openFailed();
		mockFetch.mockImplementation(() => reply(200, FEED));
		await act(() => client.refetchQueries());

		await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
		expect(document.body).toHaveFocus();
	});

	it("«Try again» pressed without focus on it, as by a mouse in Safari: the title takes focus without a scroll", async () => {
		await openFailed();
		const focus = vi.spyOn(title(), "focus");
		mockFetch.mockImplementation(() => reply(200, FEED));
		fireEvent.click(retryButton());

		await waitFor(() => expect(title()).toHaveFocus());
		expect(focus).toHaveBeenCalledWith({ preventScroll: true });
	});

	it("an empty feed keeps its empty state under the line", async () => {
		await openFailed({ ...FEED, items: [] });

		expect(screen.getByText(FEED_TEXT.emptyTitle)).toBeInTheDocument();
		expect(line()).toBeInTheDocument();
		expect(screen.queryByText(FEED_TEXT.errorTitle)).toBeNull();
	});
});

describe("Feed intro line", () => {
	const intro = () =>
		screen.getByRole("link", { name: "The ads here are a live auction demo" });

	it("loading: links to Ad Demo, readable by screen readers", () => {
		mockFetch.mockReturnValue(new Promise(() => {}));
		renderFeed();
		expect(intro()).toHaveAttribute("href", "/ads/demo");
		expect(intro().closest('[aria-hidden="true"]')).toBeNull();
	});

	it("is the same element before and after the stories arrive, so focus stays on it", async () => {
		let answer: (r: Response) => void = () => {};
		mockFetch.mockReturnValueOnce(
			new Promise<Response>((resolve) => {
				answer = resolve;
			}),
		);
		renderFeed();
		const before = intro();
		before.focus();

		answer(
			new Response(JSON.stringify(FEED), {
				status: 200,
				headers: { "content-type": "application/json" },
			}),
		);

		expect(await screen.findByText("First story")).toBeInTheDocument();
		expect(intro()).toBe(before);
		expect(before).toHaveFocus();
	});

	it("empty: still there", async () => {
		mockFetch.mockReturnValueOnce(reply(200, { ...FEED, items: [] }));
		renderFeed();
		await screen.findByText("Nothing here yet");
		expect(intro()).toHaveAttribute("href", "/ads/demo");
	});

	it("error: the error screen has its own heading and no intro", async () => {
		mockFetch.mockReturnValue(reply(503, { error: "unavailable" }));
		renderFeed();
		await screen.findByText(FEED_TEXT.errorBody);
		expect(
			screen.queryByRole("link", {
				name: "The ads here are a live auction demo",
			}),
		).not.toBeInTheDocument();
	});
});

describe("Feed for guests and members", () => {
	it.each([
		["a guest", { isLoggedIn: false, isLoading: false }],
		["a signed-in reader", { isLoggedIn: true, isLoading: false }],
		[
			"a reader whose session is still checked",
			{ isLoggedIn: false, isLoading: true },
		],
	])("%s sees «Read more» and no sign-in box", async (_, auth) => {
		useAuth.setState(auth);
		mockFetch.mockReturnValueOnce(reply(200, FEED));
		renderFeed();

		expect(await screen.findByText("First story")).toBeInTheDocument();
		expect(screen.getAllByText(FEED_TEXT.readMore).length).toBeGreaterThan(0);
		expect(screen.queryByText(/sign in/i)).toBeNull();
	});
});

describe("Feed story tags", () => {
	it("shows «Show HN» as a tag and keeps the full title in the link name", async () => {
		useAuth.setState({ isLoggedIn: true, isLoading: false });
		mockFetch.mockReturnValueOnce(
			reply(200, {
				...FEED,
				items: [
					{
						id: "t1",
						title: "Show HN: A tiny editor",
						link: "https://example.com/editor",
						createdAt: "2025-10-05T20:04:34.000Z",
					},
				],
			}),
		);
		renderFeed();

		expect(
			await screen.findByRole("heading", { name: "A tiny editor" }),
		).toBeInTheDocument();
		expect(screen.getByText("Show HN")).toBeInTheDocument();
		const link = screen.getByRole("link", {
			name: `${FEED_TEXT.readMore}: Show HN: A tiny editor`,
		});
		// Lighthouse and crawlers read the link's own text, not aria-label
		expect(link).toHaveTextContent(
			`${FEED_TEXT.readMore}: Show HN: A tiny editor`,
		);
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

	it("falls back to createdAt when pubDate is empty or broken", async () => {
		useAuth.setState({ isLoading: false, isLoggedIn: true });
		mockFetch.mockImplementation(() =>
			reply(200, {
				...FEED,
				items: [
					{
						id: "a4",
						title: "Broken pubDate",
						link: "https://x.dev/4",
						pubDate: "",
						createdAt: "2025-10-05T20:04:34.000Z",
					},
				],
			}),
		);
		renderFeed();

		expect(await screen.findByText("Broken pubDate")).toBeInTheDocument();
		expect(screen.getByText("5 Oct 2025, 20:04")).toBeInTheDocument();
		expect(screen.queryByText("Date unknown")).toBeNull();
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

describe("Feed layout", () => {
	const story = (n: number, pubDate: string) => ({
		id: `s${n}`,
		title: `Story ${n}`,
		link: `https://site${n}.dev/x`,
		pubDate,
	});

	it("puts one ad inside a long feed and names the newest story's date", async () => {
		useAuth.setState({ isLoading: false, isLoggedIn: true });
		const items = Array.from({ length: 8 }, (_, i) =>
			story(i, `2025-10-0${(i % 5) + 1}T10:00:00Z`),
		);
		mockFetch.mockImplementation(() => reply(200, { ...FEED, items }));
		renderFeed();

		expect(await screen.findByText("Story 0")).toBeInTheDocument();
		expect(document.querySelectorAll(`#${INLINE_SLOT_ID}`)).toHaveLength(1);
		// Newest of the stories, not the first one
		expect(screen.getByTestId("feed-count")).toHaveTextContent(
			/^8 stories · Latest 5 Oct 2025, 10:00$/,
		);
		// The newest story date is not a refresh time, so the header never claims one
		expect(screen.queryByText(/updated/i)).toBeNull();
	});

	it("shows the card and the newest story in the visitor's zone, without a UTC mark (switches TZ at runtime)", async () => {
		useAuth.setState({ isLoading: false, isLoggedIn: true });
		mockFetch.mockImplementation(() =>
			reply(200, { ...FEED, items: [story(1, "2025-10-05T10:00:00Z")] }),
		);
		await withTimeZone("Europe/Prague", async () => {
			renderFeed();
			expect(await screen.findByText("Story 1")).toBeInTheDocument();
			// Summer time in Prague: UTC+2
			expect(screen.getByTestId("feed-count")).toHaveTextContent(
				/^1 story · Latest 5 Oct 2025, 12:00$/,
			);
			const time = screen.getByText("5 Oct 2025, 12:00");
			expect(time).toHaveAttribute("datetime", "2025-10-05T10:00:00.000Z");
			expect(screen.queryByText(/UTC/)).toBeNull();
		});
	});

	it("names a newest story with no time as a day, in any zone", async () => {
		useAuth.setState({ isLoading: false, isLoggedIn: true });
		mockFetch.mockImplementation(() =>
			reply(200, {
				...FEED,
				items: [story(1, "2025-10-01T10:00:00Z"), story(2, "2025-10-07")],
			}),
		);
		await withTimeZone("America/Los_Angeles", async () => {
			renderFeed();
			expect(await screen.findByText("Story 2")).toBeInTheDocument();
			expect(screen.getByTestId("feed-count")).toHaveTextContent(
				/^2 stories · Latest 7 Oct 2025$/,
			);
		});
	});

	it("counts a day with no time as the start of that day when naming the newest story", async () => {
		useAuth.setState({ isLoading: false, isLoggedIn: true });
		mockFetch.mockImplementation(() =>
			reply(200, {
				...FEED,
				items: [story(1, "2025-10-07"), story(2, "2025-10-07T03:00:00Z")],
			}),
		);
		renderFeed();
		expect(await screen.findByText("Story 1")).toBeInTheDocument();
		expect(screen.getByTestId("feed-count")).toHaveTextContent(
			/^2 stories · Latest 7 Oct 2025, 03:00$/,
		);
	});

	it("skips a story dated far in the future when naming the newest one", async () => {
		useAuth.setState({ isLoading: false, isLoggedIn: true });
		mockFetch.mockImplementation(() =>
			reply(200, {
				...FEED,
				items: [
					story(1, "2025-10-01T10:00:00Z"),
					story(2, "2999-01-01T00:00:00Z"),
				],
			}),
		);
		renderFeed();

		expect(await screen.findByText("Story 1")).toBeInTheDocument();
		expect(screen.getByTestId("feed-count")).toHaveTextContent(
			/^2 stories · Latest 1 Oct 2025, 10:00$/,
		);
		expect(screen.queryByText("Just now")).toBeNull();
	});

	it("hides the latest-story line when no story has a date", async () => {
		useAuth.setState({ isLoading: false, isLoggedIn: true });
		mockFetch.mockImplementation(() =>
			reply(200, {
				...FEED,
				items: [{ id: "u1", title: "No date", link: "https://x.dev/u" }],
			}),
		);
		renderFeed();

		expect(await screen.findByText("No date")).toBeInTheDocument();
		expect(screen.getByTestId("feed-count")).toHaveTextContent(/^1 story$/);
	});

	it("keeps the widest count line on one line: short label, truncated if ever too long", async () => {
		useAuth.setState({ isLoading: false, isLoggedIn: true });
		// 30 Sept 00:00 is the widest en-GB stamp («Sept» has four letters)
		const items = Array.from({ length: 120 }, (_, i) =>
			story(i, "2026-09-30T00:00:00Z"),
		);
		mockFetch.mockImplementation(() => reply(200, { ...FEED, items }));
		renderFeed();

		expect(await screen.findByText("Story 0")).toBeInTheDocument();
		const count = screen.getByTestId("feed-count");
		expect(count).toHaveTextContent(
			/^120 stories · Latest 30 Sept 2026, 00:00$/,
		);
		expect(count).toHaveClass("truncate");
	});

	describe("after the ad module booted", () => {
		const initAds = vi.fn();

		beforeEach(() => {
			initAds.mockClear();
			Object.assign(window, { __ads: { initAds } });
			markAdsBooted();
			useAuth.setState({ isLoading: false, isLoggedIn: true });
		});

		afterEach(() => {
			resetAdsBootForTests();
			Reflect.deleteProperty(window, "__ads");
		});

		const feedOf = (count: number) => ({
			...FEED,
			items: Array.from({ length: count }, (_, i) =>
				story(i, "2025-10-01T10:00:00Z"),
			),
		});
		const slots = () => document.querySelectorAll(`#${INLINE_SLOT_ID}`);
		/** How many stories stand above the ad. */
		const storiesAbove = () =>
			screen
				.queryAllByRole("article")
				.filter(
					(card) =>
						card.compareDocumentPosition(slots()[0]) &
						Node.DOCUMENT_POSITION_FOLLOWING,
				).length;
		/** True if the slot was taken out of the page or moved: its frame then loads again, empty. */
		function watchSlot(slot: Element): () => boolean {
			const removed: Node[] = [];
			const collect = (records: MutationRecord[]) => {
				for (const { removedNodes } of records) removed.push(...removedNodes);
			};
			const observer = new MutationObserver(collect);
			observer.observe(document.body, { childList: true, subtree: true });
			return () => {
				collect(observer.takeRecords());
				observer.disconnect();
				return removed.some((node) => node.contains(slot));
			};
		}
		async function openFeed(count: number) {
			mockFetch.mockImplementation(() => reply(200, feedOf(count)));
			const { client } = renderFeed();
			await screen.findByTestId("feed-count");
			await waitFor(() => expect(slots()).toHaveLength(1));
			return async (next: number) => {
				mockFetch.mockImplementation(() => reply(200, feedOf(next)));
				await act(() => client.refetchQueries());
				await waitFor(() =>
					expect(screen.queryAllByRole("article")).toHaveLength(next),
				);
			};
		}

		it.each([
			{ count: 0, above: 0 },
			{ count: 1, above: 1 },
			{ count: 5, above: 5 },
			{ count: 6, above: 6 },
			{ count: 50, above: 6 },
		])(
			"$count stories: one slot after $above of them, one auction request",
			async ({ count, above }) => {
				await openFeed(count);
				expect(storiesAbove()).toBe(above);
				expect(initAds).toHaveBeenCalledTimes(1);
			},
		);

		it("an empty feed that gets a few stories keeps the same slot and its ad", async () => {
			const refreshTo = await openFeed(0);
			const slot = slots()[0];

			await refreshTo(3);

			expect(slots()).toHaveLength(1);
			expect(slots()[0]).toBe(slot);
			expect(storiesAbove()).toBe(3);
			expect(initAds).toHaveBeenCalledTimes(1);
		});

		it.each([
			{ from: 5, to: 6 },
			{ from: 6, to: 5 },
			{ from: 6, to: 0 },
			{ from: 50, to: 49 },
		])(
			"from $from to $to stories the slot stays, with no new request",
			async ({ from, to }) => {
				const refreshTo = await openFeed(from);
				const slot = slots()[0];
				const wasMoved = watchSlot(slot);

				await refreshTo(to);

				expect(wasMoved()).toBe(false);
				expect(slots()).toHaveLength(1);
				expect(slots()[0]).toBe(slot);
				expect(storiesAbove()).toBe(Math.min(to, 6));
				expect(initAds).toHaveBeenCalledTimes(1);
			},
		);

		it("a failed refresh and a good retry keep the same slot, with no new request", async () => {
			mockFetch.mockImplementation(() => reply(200, feedOf(20)));
			const { client } = renderFeed();
			await waitFor(() => expect(slots()).toHaveLength(1));
			const slot = slots()[0];
			const wasMoved = watchSlot(slot);

			mockFetch.mockImplementation(() => reply(503, { error: "unavailable" }));
			await act(() => client.refetchQueries());
			await screen.findByText(FEED_TEXT.refreshFailed);
			expect(slots()[0]).toBe(slot);

			mockFetch.mockImplementation(() => reply(200, feedOf(20)));
			fireEvent.click(screen.getByRole("button", { name: FEED_TEXT.retry }));
			await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
			expect(slots()).toHaveLength(1);
			expect(slots()[0]).toBe(slot);
			expect(wasMoved()).toBe(false);
			expect(initAds).toHaveBeenCalledTimes(1);
		});

		it.each([
			{ what: "another story in sixth place", swap: [5, 6] },
			{ what: "a story from below the ad jumps above it", swap: [2, 8] },
		])("$what: the ad is not touched", async ({ swap: [a, b] }) => {
			mockFetch.mockImplementation(() => reply(200, feedOf(50)));
			const { client } = renderFeed();
			await waitFor(() => expect(slots()).toHaveLength(1));
			const slot = slots()[0];
			const wasMoved = watchSlot(slot);

			const next = feedOf(50);
			const { title } = next.items[b];
			[next.items[a], next.items[b]] = [next.items[b], next.items[a]];
			mockFetch.mockImplementation(() => reply(200, next));
			await act(() => client.refetchQueries());
			await waitFor(() =>
				expect(screen.getAllByRole("article")[a]).toHaveTextContent(title),
			);

			expect(slots()[0]).toBe(slot);
			expect(wasMoved()).toBe(false);
			expect(storiesAbove()).toBe(6);
			expect(initAds).toHaveBeenCalledTimes(1);
		});

		it("no slot and no request while the feed loads and after it failed", async () => {
			let answer: (r: Promise<Response>) => void = () => {};
			mockFetch.mockReturnValueOnce(
				new Promise<Response>((resolve) => {
					answer = resolve;
				}),
			);
			renderFeed();
			expect(slots()).toHaveLength(0);

			answer(reply(200, { items: null }));

			await screen.findByRole("heading", { name: FEED_TEXT.errorTitle });
			expect(slots()).toHaveLength(0);
			expect(initAds).not.toHaveBeenCalled();
		});

		it("no slot in a short feed beside the side ads (from 1280 px)", async () => {
			vi.stubGlobal("matchMedia", (query: string) => ({
				matches: query === SIDEBARS_QUERY,
				addEventListener: () => {},
				removeEventListener: () => {},
			}));
			mockFetch.mockImplementation(() => reply(200, feedOf(3)));
			renderFeed();

			expect(await screen.findByText("Story 0")).toBeInTheDocument();
			expect(slots()).toHaveLength(0);
			expect(initAds).not.toHaveBeenCalled();
		});
	});
});

describe("storyCount", () => {
	it("uses the singular for one story", () => {
		expect(storyCount(1)).toBe("1 story");
		expect(storyCount(0)).toBe("0 stories");
		expect(storyCount(20)).toBe("20 stories");
	});
});

describe("Feed story pictures", () => {
	const PICTURES = {
		...FEED,
		items: [
			{
				id: "p1",
				title: "Lead story",
				link: "https://x/1",
				createdAt: "2026-12-16T08:00:00Z",
				image: "https://img.test/lead.jpg",
			},
			{
				id: "p2",
				title: "Row with a picture",
				link: "https://x/2",
				createdAt: "2026-12-16T07:00:00Z",
				image: "https://img.test/row.jpg",
			},
			{
				id: "p3",
				title: "Row without a picture",
				link: "https://x/3",
				createdAt: "2026-12-16T06:00:00Z",
				image: null,
			},
			{
				id: "p4",
				title: "Row with an http picture",
				link: "https://x/4",
				createdAt: "2026-12-16T05:00:00Z",
				image: "http://img.test/plain.jpg",
			},
		],
	};

	const articleOf = (title: string) => {
		const article = screen.getByText(title).closest("article");
		if (!article) throw new Error(`no article for ${title}`);
		return article;
	};

	it("the lead loads its picture at once, rows lazily; no picture or an http one → placeholder", async () => {
		mockFetch.mockReturnValueOnce(reply(200, PICTURES));
		renderFeed();
		await screen.findByText("Lead story");

		const lead = articleOf("Lead story").querySelector("img");
		expect(lead).toHaveAttribute("src", "https://img.test/lead.jpg");
		expect(lead).toHaveAttribute("loading", "eager");

		const row = articleOf("Row with a picture").querySelector("img");
		expect(row).toHaveAttribute("src", "https://img.test/row.jpg");
		expect(row).toHaveAttribute("loading", "lazy");

		for (const title of ["Row without a picture", "Row with an http picture"]) {
			const article = articleOf(title);
			expect(article.querySelector("img")).toBeNull();
			expect(
				article.querySelector('[data-testid="story-image-placeholder"]'),
			).not.toBeNull();
		}
	});

	it.each([
		["no picture", undefined],
		["an http one", "http://img.test/plain.jpg"],
	])(
		"the lead with %s shows only its text: no box, no columns",
		async (_, image) => {
			// No picture in the others either: one with a picture would be the top story
			const items = PICTURES.items.map((item) => ({ ...item, image }));
			mockFetch.mockReturnValueOnce(reply(200, { ...PICTURES, items }));
			renderFeed();
			await screen.findByText("Lead story");

			const article = articleOf("Lead story");
			expect(article.querySelector("img")).toBeNull();
			expect(
				article.querySelector('[data-testid="story-image-placeholder"]'),
			).toBeNull();
			expect(article.children).toHaveLength(1);
			expect(article).not.toHaveClass("lg:grid");
		},
	);

	it("a lead picture that fails to load keeps its box, with the placeholder", async () => {
		mockFetch.mockReturnValueOnce(reply(200, PICTURES));
		renderFeed();
		await screen.findByText("Lead story");

		const article = articleOf("Lead story");
		const picture = article.querySelector("img");
		if (!picture) throw new Error("no img");
		fireEvent.error(picture);
		expect(
			article.querySelector('[data-testid="story-image-placeholder"]'),
		).not.toBeNull();
		expect(article).toHaveClass("lg:grid");
	});

	it("a picture adds no link, no name and no tab stop", async () => {
		mockFetch.mockReturnValueOnce(reply(200, PICTURES));
		renderFeed();
		await screen.findByText("Lead story");

		// Only the story cards: the intro link under the heading is not a story's
		const stories = screen.getAllByRole("article");
		expect(
			stories.flatMap((story) => within(story).getAllByRole("link")),
		).toHaveLength(PICTURES.items.length);
		for (const link of screen.getAllByRole("link")) {
			expect(link.querySelector("img")).toBeNull();
		}
		expect(
			screen.getByRole("link", { name: `${FEED_TEXT.readMore}: Lead story` }),
		).toBeInTheDocument();
		expect(screen.queryAllByRole("img")).toHaveLength(0);
	});

	it("a refresh that changes a story's picture shows the new one", async () => {
		mockFetch.mockReturnValueOnce(reply(200, PICTURES));
		const { client } = renderFeed();
		await screen.findByText("Lead story");

		const [first, ...rest] = PICTURES.items;
		mockFetch.mockReturnValueOnce(
			reply(200, {
				...PICTURES,
				items: [{ ...first, image: "https://img.test/new.jpg" }, ...rest],
			}),
		);
		await act(() => client.refetchQueries({ queryKey: ["feed"] }));

		await waitFor(() =>
			expect(articleOf("Lead story").querySelector("img")).toHaveAttribute(
				"src",
				"https://img.test/new.jpg",
			),
		);
		expect(mockFetch).toHaveBeenCalledTimes(2);
	});

	it("the skeleton keeps the lead card and a picture box in every row", () => {
		mockFetch.mockReturnValueOnce(new Promise(() => {}));
		renderFeed();
		expect(screen.getByTestId("feed-skeleton-lead")).toBeInTheDocument();
		expect(screen.getAllByTestId("feed-skeleton-picture")).toHaveLength(5);
	});

	it("the skeleton lead card has the meta line and the stats row of the real card (AFE-R70)", () => {
		mockFetch.mockReturnValueOnce(new Promise(() => {}));
		renderFeed();
		const lead = screen.getByTestId("feed-skeleton-lead");
		expect(within(lead).getByTestId("feed-skeleton-meta")).toBeInTheDocument();
		expect(within(lead).getByTestId("feed-skeleton-stats")).toBeInTheDocument();
		const rows = screen.getAllByTestId("feed-skeleton-row");
		expect(rows).toHaveLength(5);
		for (const row of rows) {
			expect(
				within(row).getByTestId("feed-skeleton-picture"),
			).toBeInTheDocument();
		}
	});
});
