import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RawFeedItem } from "@/types/feed";
import ArticlePage from "./ArticlePage";

const HN_ITEM = "https://news.ycombinator.com/item?id=42";
const DISCUSSION = "Discussion on Hacker News";
const NEXT = "Next stories";

const serviceLines = (points: number, comments: number, url = HN_ITEM) =>
	`<p>Comments URL: ${url}</p><p>Points: ${points}</p><p># Comments: ${comments}</p>`;

const item = (id: string, over: Partial<RawFeedItem> = {}): RawFeedItem => ({
	id,
	title: `Story ${id}`,
	link: `https://news.example/${id}`,
	pubDate: "2025-10-05T20:04:00Z",
	content: serviceLines(120, 45),
	...over,
});

const json = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const newClient = () =>
	new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** Opens story `id`; `feed: null` is a feed that fails. */
async function openStory(
	id: string,
	feed: RawFeedItem[] | null,
	client = newClient(),
) {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: RequestInfo | URL) => {
			if (!String(input).endsWith("/feed")) {
				return json(200, {
					url: feed?.find((s) => s.id === id)?.link,
					title: "Server title",
					html: "<p>The text</p>",
				});
			}
			return feed ? json(200, { items: feed }) : json(500, {});
		}),
	);
	render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[`/news/${id}`]}>
				<Routes>
					<Route path="/news/:id" element={<ArticlePage />} />
				</Routes>
			</MemoryRouter>
		</QueryClientProvider>,
	);
	await screen.findByText("The text");
	await waitFor(() => expect(client.isFetching()).toBe(0));
}

const nextSection = () => screen.queryByRole("region", { name: NEXT });

afterEach(() => vi.unstubAllGlobals());

describe("line under the story's title", () => {
	const line = () => screen.getByTestId("story-line");

	it("date, points, comments and the discussion, in a new tab", async () => {
		await openStory("a", [item("a")]);
		expect(line()).toHaveTextContent(/5 Oct 2025/);
		expect(line()).toHaveTextContent("120 points");
		expect(line()).toHaveTextContent("45 comments");
		const link = within(line()).getByRole("link", { name: DISCUSSION });
		expect(link).toHaveAttribute("href", HN_ITEM);
		expect(link).toHaveAttribute("target", "_blank");
		expect(link).toHaveAttribute("rel", "noopener noreferrer");
	});

	it("0 points and 0 comments are shown, missing ones are not; a bad date says so", async () => {
		await openStory("a", [
			item("a", { content: serviceLines(0, 0), pubDate: "soon" }),
		]);
		expect(line()).toHaveTextContent("0 points");
		expect(line()).toHaveTextContent("0 comments");
		expect(line()).toHaveTextContent("Date unknown");
	});

	it("a story from another feed: the date only", async () => {
		await openStory("a", [item("a", { content: "<p>Just text</p>" })]);
		expect(line()).toHaveTextContent(/5 Oct 2025/);
		expect(line()).not.toHaveTextContent(/points|comments/);
		expect(within(line()).queryByRole("link")).toBeNull();
	});

	it("a story that is the discussion itself: «Open original» only", async () => {
		await openStory("a", [item("a", { link: HN_ITEM })]);
		expect(screen.getByRole("link", { name: "Open original" })).toHaveAttribute(
			"href",
			HN_ITEM,
		);
		expect(screen.queryByRole("link", { name: DISCUSSION })).toBeNull();
	});

	it("a story no longer in the feed: an empty line that keeps its place", async () => {
		await openStory("gone", [item("a")]);
		expect(line()).toHaveTextContent("");
		expect(within(line()).queryByRole("link")).toBeNull();
	});
});

describe("next stories", () => {
	it("the 3 stories after this one, one heading level below the section's", async () => {
		await openStory(
			"b",
			["a", "b", "c", "d", "e", "f"].map((id) => item(id)),
		);
		const section = screen.getByRole("region", { name: NEXT });
		expect(
			within(section).getByRole("heading", { level: 2, name: NEXT }),
		).toBeInTheDocument();
		expect(
			within(section)
				.getAllByRole("heading", { level: 3 })
				.map((h) => h.textContent),
		).toEqual(["Story c", "Story d", "Story e"]);
		// At the end of the page the way back to the list is offered again
		expect(screen.getAllByRole("link", { name: "Back to feed" })).toHaveLength(
			2,
		);
	});

	it.each([
		["the only story in the feed", [item("a")]],
		["an empty feed", []],
		["a feed that failed", null],
	])("no section for %s", async (_name, feed) => {
		await openStory("a", feed);
		expect(nextSection()).toBeNull();
		expect(screen.getAllByRole("link", { name: "Back to feed" })).toHaveLength(
			1,
		);
	});
});

it("the story page does not refresh an old feed: «Back» finds it as it was left", async () => {
	const client = newClient();
	client.setQueryData(["feed"], { items: [] }, { updatedAt: 1 });
	await openStory("a", null, client);
	const asked = vi.mocked(fetch).mock.calls.map(([input]) => String(input));
	expect(asked.filter((url) => url.endsWith("/feed"))).toEqual([]);
});
