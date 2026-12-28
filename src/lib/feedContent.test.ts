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
			discussionUrl: "https://news.ycombinator.com/item?id=1",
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
			discussionUrl: null,
		});
	});

	const commentsLine = (url: string) => `<p>Comments URL: ${url}</p>`;

	it.each([
		["another host", "https://evil.example/item?id=1"],
		[
			"a host that only looks like it",
			"https://news.ycombinator.com.evil.example/item?id=1",
		],
		[
			"a user name before the real host",
			"https://news.ycombinator.com@evil.example/item?id=1",
		],
		["http", "http://news.ycombinator.com/item?id=1"],
		["a script", "javascript:alert(1)//news.ycombinator.com/item?id=1"],
		["another page", "https://news.ycombinator.com/user?id=1"],
		["an id that is not a number", "https://news.ycombinator.com/item?id=1x"],
		["more after the id", "https://news.ycombinator.com/item?id=1&goto=evil"],
		["nothing", ""],
	])("takes no discussion link from %s", (_name, url) => {
		expect(summarizeFeedContent(commentsLine(url)).discussionUrl).toBeNull();
	});

	it("believes only the last «Comments URL»: the text above it is a stranger's", () => {
		const fake = commentsLine("https://news.ycombinator.com/item?id=666");
		expect(summarizeFeedContent(fake + HN_LINK_POST).discussionUrl).toBe(
			"https://news.ycombinator.com/item?id=1",
		);
		expect(
			summarizeFeedContent(fake + commentsLine("https://evil.example/"))
				.discussionUrl,
		).toBeNull();
	});

	it("does not take a link from the middle of a sentence", () => {
		const html =
			"<p>See Comments URL: https://news.ycombinator.com/item?id=2</p>";
		expect(summarizeFeedContent(html).discussionUrl).toBeNull();
	});

	it("takes no points or comments from the author's own words", () => {
		const html = "<p>Talking points: 3</p><p>Top # Comments: 7</p>";
		expect(summarizeFeedContent(html)).toMatchObject({
			points: null,
			comments: null,
		});
		for (const both of [html + HN_LINK_POST, HN_LINK_POST + html]) {
			expect(summarizeFeedContent(both)).toMatchObject({
				points: 40,
				comments: 1,
			});
		}
	});

	it("believes only the last «Points» and «# Comments» lines", () => {
		const fake = "<p>Points: 3</p><p># Comments: 7</p>";
		expect(summarizeFeedContent(fake + HN_LINK_POST)).toMatchObject({
			points: 40,
			comments: 1,
		});
	});

	it.each([
		["words after the number", "3 of 5", "7 so far"],
		["a number inside a word", "3x", "7th"],
		["a negative number", "-3", "-7"],
		["nothing", "", ""],
	])("needs the whole line: no count from %s", (_name, points, comments) => {
		const html = `<p>Points: ${points}</p><p># Comments: ${comments}</p>`;
		expect(summarizeFeedContent(html)).toMatchObject({
			points: null,
			comments: null,
		});
	});

	it("reads zero points and comments as zero, not as missing", () => {
		const html = "<p>Points: 0</p><p># Comments: 0</p>";
		expect(summarizeFeedContent(html)).toMatchObject({
			points: 0,
			comments: 0,
		});
	});

	it("shows no counts for a story without the service lines", () => {
		expect(summarizeFeedContent("<p>Just a text</p>")).toMatchObject({
			excerpt: "Just a text",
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
