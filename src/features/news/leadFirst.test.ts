import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedItem } from "@/types/feed";
import { leadFirst, newestStory } from "./leadFirst";

const PICTURE = "https://img.example/1.png";

/** Story `n` of a feed sorted as the API sends it: each one is a minute older than the one before. */
const story = (n: number, extra: Partial<FeedItem> = {}): FeedItem => ({
	id: `s-${n}`,
	title: `Story ${n}`,
	link: `https://news.example/${n}`,
	date: new Date(Date.UTC(2026, 11, 31, 12, 60 - n)).toISOString(),
	excerpt: null,
	points: null,
	comments: null,
	discussionUrl: null,
	image: null,
	...extra,
});

/** Eight stories; `extras` by place, counted from 1. */
const feedOf = (extras: Record<number, Partial<FeedItem>> = {}) =>
	Array.from({ length: 8 }, (_, i) => story(i + 1, extras[i + 1]));

const order = (items: FeedItem[]) =>
	leadFirst({ items, cursor: null }).items.map(({ id }) =>
		Number(id.replace("s-", "")),
	);
const AS_SENT = [1, 2, 3, 4, 5, 6, 7, 8];

beforeEach(() => {
	vi.useFakeTimers({ now: new Date("2026-12-31T18:00:00Z") });
});
afterEach(() => {
	vi.useRealTimers();
});

describe("leadFirst", () => {
	it.each<[string, Record<number, Partial<FeedItem>>, number[]]>([
		["a picture at place 1", { 1: { image: PICTURE } }, AS_SENT],
		[
			"a picture at place 5",
			{ 5: { image: PICTURE } },
			[5, 1, 2, 3, 4, 6, 7, 8],
		],
		[
			"a picture at place 6 is too far down",
			{ 6: { image: PICTURE } },
			AS_SENT,
		],
		[
			"a summary is enough",
			{ 3: { excerpt: "What it is about" } },
			[3, 1, 2, 4, 5, 6, 7, 8],
		],
		[
			"a newer summary goes before an older picture",
			{ 2: { excerpt: "What it is about" }, 4: { image: PICTURE } },
			[2, 1, 3, 4, 5, 6, 7, 8],
		],
		["none has either", {}, AS_SENT],
	])("%s", (_case, extras, expected) => {
		expect(order(feedOf(extras))).toEqual(expected);
	});

	it("takes the newest by date, not by place", () => {
		const items = feedOf({
			2: { image: PICTURE, date: "2026-12-01T10:00:00Z" },
			4: { image: PICTURE },
		});
		expect(order(items)[0]).toBe(4);
	});

	it("a date far ahead is not the newest", () => {
		const items = feedOf({
			2: { image: PICTURE, date: "2036-01-01T10:00:00Z" },
			4: { image: PICTURE },
		});
		expect(order(items)[0]).toBe(4);
	});

	it("without dates takes the first that has a picture or a summary", () => {
		const items = feedOf({
			2: { image: PICTURE, date: null },
			4: { image: PICTURE, date: null },
		});
		expect(order(items)[0]).toBe(2);
	});

	it("one story and an empty feed stay as they are", () => {
		expect(order([story(1)])).toEqual([1]);
		expect(order([])).toEqual([]);
	});

	it("keeps the feed's title and does not change the feed it got", () => {
		const items = feedOf({ 3: { image: PICTURE } });
		const feed = { items, cursor: "c", title: "Hacker News" };
		expect(leadFirst(feed)).toMatchObject({
			cursor: "c",
			title: "Hacker News",
		});
		expect(feed.items.map(({ id }) => id)).toEqual(
			AS_SENT.map((n) => `s-${n}`),
		);
	});
});

describe("newestStory", () => {
	it("the earlier in the list of two stories with one date", () => {
		const date = "2026-12-31T10:00:00Z";
		expect(newestStory([story(1, { date }), story(2, { date })])?.id).toBe(
			"s-1",
		);
	});
});
