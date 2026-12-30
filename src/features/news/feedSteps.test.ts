import { describe, expect, it } from "vitest";
import { readFeedEntry, stepsToFeed } from "./feedSteps";

describe("readFeedEntry", () => {
	it.each([0, 7])("the number %i is read", (feedEntry) => {
		expect(readFeedEntry({ feedEntry, title: "Story" })).toBe(feedEntry);
	});

	it.each([
		["no state", null],
		["undefined", undefined],
		["a string", "feedEntry"],
		["an array", [1]],
		["no number in it", { title: "Story" }],
		["null", { feedEntry: null }],
		["text", { feedEntry: "1" }],
		["a negative number", { feedEntry: -1 }],
		["a fraction", { feedEntry: 1.5 }],
		["NaN", { feedEntry: Number.NaN }],
		["Infinity", { feedEntry: Number.POSITIVE_INFINITY }],
	])("%s: not known", (_name, state) => {
		expect(readFeedEntry(state)).toBeNull();
	});
});

describe("stepsToFeed", () => {
	it.each([
		["a story opened from the feed", 2, 3, 1],
		["the feed is the first entry", 0, 2, 2],
		["already on the feed's entry", 2, 2, 0],
		["the feed after the current entry", 3, 2, null],
		["no feed in the state", null, 2, null],
		["no number of the current entry", 2, null, null],
	])("%s", (_name, feedEntry, current, steps) => {
		expect(stepsToFeed(feedEntry, current)).toBe(steps);
	});
});
