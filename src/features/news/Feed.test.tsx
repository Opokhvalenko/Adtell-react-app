import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WAKE_UP_TEXT } from "@/components/WakeUpNotice";
import { SLOW_REQUEST_MS } from "@/config/timing";
import { formatArticleDate, formatRelative } from "@/lib/utils/formatDate";
import Feed from "./Feed";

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
		defaultOptions: { queries: { retry: false, gcTime: 0 } },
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

describe("Feed dates", () => {
	const PUB = "2026-12-07T10:00:00.000Z";
	const STORED = "2026-12-07T12:00:00.000Z";
	const LEGACY =
		"Mon Dec 07 2026 10:00:00 GMT+0000 (Coordinated Universal Time)";
	const HOUR_MS = 60 * 60 * 1000;
	const item = (id: string, extra: Record<string, unknown>) => ({
		id,
		title: `Story ${id}`,
		link: `https://x/${id}`,
		...extra,
	});
	const withItems = (...items: Array<Record<string, unknown>>) => ({
		...FEED,
		items,
	});
	// Expected text comes from the same helpers with the same default locale,
	// so these tests pass whatever locale the machine runs in.
	const articleTime = (container: HTMLElement, iso: string) =>
		container.querySelector(`article time[datetime="${iso}"]`);

	it("shows the publish date as a readable <time>, not the raw string", async () => {
		mockFetch.mockReturnValueOnce(
			reply(200, withItems(item("a", { pubDate: PUB, createdAt: STORED }))),
		);
		const { container } = renderFeed();
		await screen.findByText("Story a");
		expect(articleTime(container, PUB)?.textContent).toBe(
			formatArticleDate(PUB),
		);
		expect(screen.queryByText(PUB)).not.toBeInTheDocument();
	});

	it("still reads the legacy date text", async () => {
		mockFetch.mockReturnValueOnce(
			reply(200, withItems(item("a", { createdAt: LEGACY }))),
		);
		const { container } = renderFeed();
		await screen.findByText("Story a");
		expect(articleTime(container, PUB)).not.toBeNull();
		expect(screen.queryByText(LEGACY)).not.toBeInTheDocument();
	});

	it("falls back to the stored date when pubDate is empty", async () => {
		mockFetch.mockReturnValueOnce(
			reply(200, withItems(item("a", { pubDate: "", createdAt: STORED }))),
		);
		const { container } = renderFeed();
		await screen.findByText("Story a");
		expect(articleTime(container, STORED)).not.toBeNull();
	});

	it("says how old the newest story is instead of 'Updated just now'", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const now = Date.parse(STORED) + 2 * HOUR_MS;
		vi.setSystemTime(now);
		mockFetch.mockReturnValueOnce(
			// Newest by date is the second item, not the first.
			reply(
				200,
				withItems(item("a", { pubDate: PUB }), item("b", { pubDate: STORED })),
			),
		);
		const { container } = renderFeed();
		await screen.findByText("Story a");
		expect(screen.queryByText(/Updated just now/)).not.toBeInTheDocument();
		const header = container.querySelector(
			`section > div:first-child time[datetime="${STORED}"]`,
		);
		expect(header?.textContent).toBe(formatRelative(STORED, now));
	});

	it("hides the 'latest' line for a date in the future", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(Date.parse(PUB) - 24 * HOUR_MS);
		mockFetch.mockReturnValueOnce(
			reply(200, withItems(item("a", { pubDate: PUB }))),
		);
		const { container } = renderFeed();
		await screen.findByText("Story a");
		expect(
			container.querySelector("section > div:first-child time"),
		).toBeNull();
	});

	it("shows no date and no 'latest' line when there is no valid date", async () => {
		mockFetch.mockReturnValueOnce(
			reply(200, withItems(item("a", { pubDate: "08.12" }))),
		);
		const { container } = renderFeed();
		await screen.findByText("Story a");
		expect(container.querySelector("time")).toBeNull();
	});
});
