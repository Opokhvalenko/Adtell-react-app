import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOAD_ERROR_TEXT } from "@/components/loadErrorText";
import Feed from "./Feed";
import { FEED_TEXT } from "./feedText";

const stories = (from: number, count: number) =>
	Array.from({ length: count }, (_, i) => ({
		id: `s-${from + i}`,
		title: `Story ${from + i}`,
		link: `https://news.example/${from + i}`,
	}));

const mockFetch = vi.fn();
/** `null` is an answer the page cannot read: it fails at once, without repeats. */
const answerWith = (items: ReturnType<typeof stories> | null) =>
	mockFetch.mockImplementation(() =>
		Promise.resolve(
			new Response(JSON.stringify({ title: "Feed", cursor: null, items }), {
				status: 200,
				headers: { "content-type": "application/json" },
			}),
		),
	);

const storyLink = (n: number) =>
	screen.getByRole("link", { name: `${FEED_TEXT.readMore}: Story ${n}` });
const title = () =>
	screen.getByRole("heading", { level: 1, name: FEED_TEXT.title });

function renderFeed() {
	const client = new QueryClient();
	render(
		<QueryClientProvider client={client}>
			<MemoryRouter>
				<Feed />
			</MemoryRouter>
		</QueryClientProvider>,
	);
	return client;
}

/** The feed with stories 10–19; the returned function refreshes it to other stories. */
async function openFeed() {
	answerWith(stories(10, 10));
	const client = renderFeed();
	await screen.findByRole("link", { name: /Story 10$/ });
	return async (items: ReturnType<typeof stories>) => {
		answerWith(items);
		await act(() => client.refetchQueries());
		// The new list is on screen a moment after the answer
		await waitFor(() =>
			expect(
				screen.queryAllByRole("article").map((story) => story.textContent),
			).toEqual(items.map(({ title }) => expect.stringContaining(title))),
		);
	};
}

beforeEach(() => {
	mockFetch.mockReset();
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe("focus on a story while a refresh changes the feed", () => {
	it.each([
		["the top story becomes a row", 10],
		["a row moves below the ad", 15],
	])("%s: focus stays on it, without a scroll", async (_case, n) => {
		const refreshTo = await openFeed();
		storyLink(n).focus();
		const focus = vi.spyOn(HTMLElement.prototype, "focus");

		await refreshTo(stories(9, 11));

		expect(storyLink(n)).toHaveFocus();
		for (const [options] of focus.mock.calls) {
			expect(options).toEqual({ preventScroll: true });
		}
		focus.mockRestore();
	});

	it("the story's link is still there: focus is not set again", async () => {
		const refreshTo = await openFeed();
		storyLink(12).focus();
		const focus = vi.spyOn(storyLink(12), "focus");
		await refreshTo(stories(9, 11));
		expect(storyLink(12)).toHaveFocus();
		expect(focus).not.toHaveBeenCalled();
	});

	it("a row becomes the top story: focus stays on it", async () => {
		const refreshTo = await openFeed();
		storyLink(11).focus();
		await refreshTo(stories(11, 9));
		expect(storyLink(11)).toHaveFocus();
	});

	it("the story moves in every refresh: focus stays on it each time", async () => {
		const refreshTo = await openFeed();
		storyLink(10).focus();
		await refreshTo(stories(9, 11));
		await refreshTo(stories(4, 16));
		expect(storyLink(10)).toHaveFocus();
	});

	it.each([
		["other stories came", stories(30, 10)],
		["the feed is empty", []],
	])(
		"the story is gone, %s: the title takes focus without a scroll",
		async (_case, items) => {
			const refreshTo = await openFeed();
			storyLink(19).focus();
			const focus = vi.spyOn(title(), "focus");

			await refreshTo(items);

			expect(title()).toHaveFocus();
			expect(focus).toHaveBeenCalledWith({ preventScroll: true });
		},
	);

	it("no focus in the feed: a refresh does not take it", async () => {
		const refreshTo = await openFeed();
		await refreshTo(stories(30, 10));
		expect(document.body).toHaveFocus();
	});

	it("the reader has left the story: a refresh does not bring focus back", async () => {
		const refreshTo = await openFeed();
		storyLink(10).focus();
		storyLink(10).blur();
		await refreshTo(stories(9, 11));
		expect(document.body).toHaveFocus();
	});

	it("the reader is in another window: focus is still on the story after a refresh", async () => {
		const refreshTo = await openFeed();
		storyLink(10).focus();
		// The browser sends this when the window loses focus; the link stays the active element
		fireEvent.blur(storyLink(10));
		await refreshTo(stories(9, 11));
		expect(storyLink(10)).toHaveFocus();
	});

	it("the first load failed with focus on the intro link: «Try again» leads to the title", async () => {
		answerWith(null);
		renderFeed();
		screen.getByRole("link", { name: /live auction demo/ }).focus();
		const retry = await screen.findByRole("button", {
			name: LOAD_ERROR_TEXT.retry,
		});
		retry.focus();
		answerWith(stories(10, 10));

		fireEvent.click(retry);

		await screen.findByRole("link", { name: /Story 10$/ });
		await waitFor(() => expect(title()).toHaveFocus());
	});
});
