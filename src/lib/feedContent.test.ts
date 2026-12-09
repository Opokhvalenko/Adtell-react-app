import { describe, expect, it } from "vitest";
import { clampText, EXCERPT_MAX, summarizeFeedContent } from "./feedContent";

const HN_LINK_POST = `
<p>Article URL: <a href="https://fi-le.net/oss/">https://fi-le.net/oss/</a></p>
<p>Comments URL: <a href="https://news.ycombinator.com/item?id=1">https://news.ycombinator.com/item?id=1</a></p>
<p>Points: 40</p>
<p># Comments: 1</p>`;

describe("summarizeFeedContent", () => {
	it("reads points and comments from a Hacker News link post, with no teaser", () => {
		expect(summarizeFeedContent(HN_LINK_POST)).toEqual({
			excerpt: null,
			points: 40,
			comments: 1,
		});
	});

	it("keeps the author's text of a Show HN post as plain text", () => {
		const html = `<p>Hey HN,<p>I built a <b>toolkit</b> &amp; CLI.${HN_LINK_POST}`;
		const summary = summarizeFeedContent(html);
		expect(summary.excerpt).toBe("Hey HN, I built a toolkit & CLI.");
		expect(summary.points).toBe(40);
	});

	it("never returns markup or runs it", () => {
		const html = `<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script><p>Safe text</p>`;
		const summary = summarizeFeedContent(html);
		expect(summary.excerpt).toBe("Safe text");
		expect((window as { __pwned?: number }).__pwned).toBeUndefined();
	});

	it.each([[null], [undefined], [""]])("handles %s", (value) => {
		expect(summarizeFeedContent(value)).toEqual({
			excerpt: null,
			points: null,
			comments: null,
		});
	});

	it("caps a long text, ellipsis included", () => {
		const long = `<p>${"word ".repeat(100)}</p>`;
		const excerpt = summarizeFeedContent(long).excerpt ?? "";
		expect(excerpt.length).toBeLessThanOrEqual(EXCERPT_MAX);
		expect(excerpt.endsWith("…")).toBe(true);
	});
});

describe("clampText", () => {
	it("leaves short text alone", () => {
		expect(clampText("short", 10)).toBe("short");
	});

	it("cuts on a word and stays within the limit", () => {
		const out = clampText("alpha beta gamma delta", 12);
		expect(out).toBe("alpha beta…");
		expect(out.length).toBeLessThanOrEqual(12);
	});

	it("cuts inside one very long word when there is no space", () => {
		const out = clampText("x".repeat(50), 10);
		expect(out).toBe(`${"x".repeat(9)}…`);
	});
});
