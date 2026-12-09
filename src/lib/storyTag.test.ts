import { describe, expect, it } from "vitest";
import { splitStoryTag } from "./storyTag";

describe("splitStoryTag", () => {
	it("takes the tag off the title", () => {
		expect(splitStoryTag("Show HN: A tiny editor")).toEqual({
			tag: "Show HN",
			title: "A tiny editor",
		});
		expect(splitStoryTag("Launch HN: Acme (YC W26)")).toEqual({
			tag: "Launch HN",
			title: "Acme (YC W26)",
		});
	});

	it("ignores case in the prefix", () => {
		expect(splitStoryTag("ask hn: why?").tag).toBe("Ask HN");
	});

	it("leaves other titles alone, including a tag in the middle", () => {
		expect(splitStoryTag("Why I left Show HN: a story")).toEqual({
			tag: null,
			title: "Why I left Show HN: a story",
		});
		expect(splitStoryTag("Show HNews")).toEqual({
			tag: null,
			title: "Show HNews",
		});
	});

	it("never leaves an empty heading", () => {
		expect(splitStoryTag("Show HN:  ")).toEqual({
			tag: null,
			title: "Show HN:  ",
		});
	});
});
