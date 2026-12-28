import { describe, expect, it } from "vitest";
import type { FeedItem } from "@/types/feed";
import { pickNextStories } from "./pickNextStories";

const story = (id: string): FeedItem => ({
	id,
	title: `Story ${id}`,
	link: `https://news.example/${id}`,
	// The same date everywhere: the order is the feed's, not one made from dates
	date: "2026-12-28T10:00:00Z",
	excerpt: null,
	points: null,
	comments: null,
	discussionUrl: null,
	image: null,
});
const feed = (ids: string) => Array.from(ids, story);
const next = (ids: string, id: string) =>
	pickNextStories(feed(ids), id)
		.map((s) => s.id)
		.join("");

describe("pickNextStories", () => {
	it.each([
		{ name: "the 3 after the open one", ids: "abcdef", id: "b", want: "cde" },
		{ name: "from the top at the end", ids: "abcdef", id: "f", want: "abc" },
		{ name: "over the end and on", ids: "abcdef", id: "e", want: "fab" },
		{ name: "never the open one", ids: "abc", id: "b", want: "ca" },
		{ name: "not in the feed: the first 3", ids: "abcd", id: "x", want: "abc" },
		{ name: "not in a feed of 2: each once", ids: "ab", id: "x", want: "ab" },
		{ name: "the only story", ids: "a", id: "a", want: "" },
		{ name: "an empty feed", ids: "", id: "a", want: "" },
		{ name: "the open one sent twice", ids: "abac", id: "a", want: "bc" },
	])("$name", ({ ids, id, want }) => {
		expect(next(ids, id)).toBe(want);
	});
});
