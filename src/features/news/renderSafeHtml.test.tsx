import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderSafeHtml } from "./renderSafeHtml";

describe("renderSafeHtml (article body)", () => {
	const html = (markup: string) =>
		render(<div>{renderSafeHtml(markup)}</div>).container.innerHTML;

	it("drops scripts and event handlers", () => {
		const out = html('<p onclick="alert(1)">text</p><script>alert(1)</script>');
		expect(out).toContain("text");
		expect(out).not.toMatch(/script|onclick/);
	});

	it("drops javascript: links but keeps http(s) links", () => {
		expect(html('<a href="javascript:alert(1)">x</a>')).not.toContain(
			"javascript",
		);
		expect(html('<a href="https://news.test/">x</a>')).toContain(
			'href="https://news.test/"',
		);
	});

	// The article styles give inline code a chip (index.css): it must reach the page as code
	it("keeps inline code in a paragraph, a heading and a link, and code in a block", () => {
		const out = html(
			"<p>Run <code>npm ci</code></p><h2>Use <code>vite</code></h2>" +
				'<p><a href="https://news.test/"><code>docs</code></a></p><pre><code>x = 1</code></pre>',
		);
		expect(out).toContain("<p>Run <code>npm ci</code></p>");
		expect(out).toMatch(/<h[2-4]>Use <code>vite<\/code><\/h[2-4]>/);
		expect(out).toMatch(/<a [^>]*><code>docs<\/code><\/a>/);
		expect(out).toContain("<pre><code>x = 1</code></pre>");
	});

	it("sends no referrer when it loads an article image", () => {
		expect(html('<img src="https://cdn.test/p.png">')).toContain(
			'referrerpolicy="no-referrer"',
		);
	});

	it("keeps only https images", () => {
		expect(html('<img src="http://tracker.test/p.gif">')).not.toContain("<img");
		expect(html('<img src="https://cdn.test/p.png">')).toContain(
			'src="https://cdn.test/p.png"',
		);
	});

	describe("relative addresses", () => {
		const article = "https://news.test/story/1";
		const withBase = (markup: string) =>
			render(<div>{renderSafeHtml(markup, article)}</div>).container.innerHTML;

		it("resolve against the article, not this app", () => {
			expect(withBase('<a href="/about">x</a>')).toContain(
				'href="https://news.test/about"',
			);
			expect(withBase('<img src="pics/p.png">')).toContain(
				'src="https://news.test/story/pics/p.png"',
			);
		});

		it("are dropped when the article URL is unknown", () => {
			expect(html('<a href="/about">x</a>')).not.toContain("href");
			expect(html('<img src="/p.png">')).not.toContain("<img");
		});

		it("never turn another scheme into a link", () => {
			expect(withBase('<a href="javascript:alert(1)">x</a>')).not.toContain(
				"href",
			);
			expect(withBase('<img src="data:image/png;base64,AAAA">')).not.toContain(
				"<img",
			);
		});

		it("drop an image that resolves to http (article served over http)", () => {
			const out = render(
				<div>{renderSafeHtml('<img src="p.png">', "http://news.test/")}</div>,
			).container.innerHTML;
			expect(out).not.toContain("<img");
		});
	});
});
