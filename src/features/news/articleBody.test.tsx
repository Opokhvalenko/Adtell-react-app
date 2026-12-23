import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderArticleBody, renderSafeHtml } from "./renderSafeHtml";

const ARTICLE = "https://news.test/story/1";

function body(html: string, titles: string[] = []) {
	const { nodes, isEmpty } = renderArticleBody(html, {
		articleUrl: ARTICLE,
		titles,
	});
	const { container } = render(<div>{nodes}</div>);
	const root = container.firstElementChild as HTMLElement;
	const headings = Array.from(root.querySelectorAll("h1,h2,h3,h4,h5,h6")).map(
		(h) => `${h.tagName.toLowerCase()}:${h.textContent}`,
	);
	return { root, headings, isEmpty, text: root.textContent ?? "" };
}

describe("renderSafeHtml — failed on main", () => {
	it("renders no h1: the page title is the only one", () => {
		const { container } = render(
			<div>{renderSafeHtml("<h2>A</h2><h1>B</h1>")}</div>,
		);
		expect(container.querySelector("h1")).toBeNull();
	});

	it("does not show the text of style, script or other non-story blocks", () => {
		const { container } = render(
			<div>
				{renderSafeHtml(
					"<p>a</p><style>p{}</style><script>x()</script><noscript>Enable JS</noscript>" +
						"<textarea>t</textarea><select><option>o</option></select><svg><title>s</title><text>chart</text></svg><p>b</p>",
				)}
			</div>,
		);
		expect(container.textContent).toBe("ab");
	});

	it("does not show a leading style or noscript block either", () => {
		const { container } = render(
			<div>
				{renderSafeHtml(
					"<style>p{}</style><noscript><p>Enable JS</p></noscript><p>x</p>",
				)}
			</div>,
		);
		expect(container.textContent).toBe("x");
	});
});

describe("renderArticleBody — repeated title (exact)", () => {
	it.each([
		["case", "<h1>Big News Today</h1>", "big news today"],
		["extra spaces", "<h1>  Big   News\nToday </h1>", "Big News Today"],
		["NBSP", "<h1>Big\u00a0News Today</h1>", "Big News Today"],
		["zero-width", "<h1>Big\u200b News Today</h1>", "Big News Today"],
		["curly quotes", "<h1>“Big” News’s</h1>", '"Big" News\'s'],
		["NFKC full-width", "<h1>ＢＩＧ news</h1>", "BIG news"],
	])("drops the heading equal to the title — %s", (_, html, title) => {
		const { headings } = body(`${html}<p>Text</p>`, [title]);
		expect(headings).toEqual([]);
	});

	it("drops only the first match", () => {
		const { root, headings } = body(
			"<h2>Same</h2><p>first</p><h3>Same</h3><p>second</p>",
			["Same"],
		);
		expect(headings).toEqual(["h2:Same"]);
		expect(root.textContent).toBe("firstSamesecond");
	});

	it("matches across a line break and bidi marks", () => {
		const lrm = String.fromCodePoint(0x200e);
		const { headings } = body(`<h1>Big<br>News${lrm}</h1><p>x</p>`, [
			"Big News",
		]);
		expect(headings).toEqual([]);
	});

	it("keeps an image inside a link of the dropped heading", () => {
		const { root, headings } = body(
			'<h1><a href="/home"><img src="https://cdn.test/logo.png" alt="Logo"></a>Title</h1>',
			["Title"],
		);
		expect(headings).toEqual([]);
		expect(root.querySelector("img")?.getAttribute("alt")).toBe("Logo");
	});

	it("drops an exact match later in the body", () => {
		const { headings } = body("<h2>Intro</h2><p>x</p><h2>Same</h2>", ["Same"]);
		expect(headings).toEqual(["h2:Intro"]);
	});

	it("keeps every heading when none matches", () => {
		const { headings } = body("<h1>Other</h1><p>x</p>", ["Title"]);
		expect(headings).toEqual(["h2:Other"]);
	});

	it("keeps every heading when there is no title, also «Untitled story»", () => {
		const { headings } = body("<h1>Untitled story</h1><p>x</p>", []);
		expect(headings).toEqual(["h2:Untitled story"]);
		expect(body("<h1>A</h1>", ["", "  "]).headings).toEqual(["h2:A"]);
	});

	it("drops a heading equal to the server title when the card title differs", () => {
		const { headings } = body("<h1>Server headline</h1><p>x</p>", [
			"Card headline",
			"Server headline",
		]);
		expect(headings).toEqual([]);
	});

	it("keeps an https image from the dropped heading", () => {
		const { root, headings } = body(
			'<h1><img src="https://cdn.test/p.png" alt="Pic">Title</h1><p>x</p>',
			["Title"],
		);
		expect(headings).toEqual([]);
		expect(root.querySelector("img")?.getAttribute("alt")).toBe("Pic");
		expect(root.textContent).toBe("x");
	});
});

describe("renderArticleBody — title with a site suffix", () => {
	const headline = "Markets fall again";

	it.each([" | ", " - ", " – ", " — "])(
		"drops the first heading equal to «Headline%sSite»",
		(sep) => {
			const { headings } = body(`<h1>${headline}</h1><p>x</p>`, [
				`${headline}${sep}Site`,
			]);
			expect(headings).toEqual([]);
		},
	);

	it("drops «Trump - Putin summit» for «Trump - Putin summit | Site»", () => {
		const { headings } = body("<h1>Trump - Putin summit</h1><p>x</p>", [
			"Trump - Putin summit | Site",
		]);
		expect(headings).toEqual([]);
	});

	it("does not drop it after some text", () => {
		const { headings } = body(`<p>Lead</p><h1>${headline}</h1>`, [
			`${headline} | Site`,
		]);
		expect(headings).toEqual([`h2:${headline}`]);
	});

	it("does not drop it after a link (a breadcrumb)", () => {
		const { headings } = body(`<a href="/news">News</a><h1>${headline}</h1>`, [
			`${headline} | Site`,
		]);
		expect(headings).toEqual([`h2:${headline}`]);
	});

	it("does not drop a heading under 12 characters", () => {
		const { headings } = body("<h1>Short one</h1><p>x</p>", [
			"Short one | Site",
		]);
		expect(headings).toEqual(["h2:Short one"]);
	});

	it("does not drop a heading equal to a later segment", () => {
		const { headings } = body("<h1>The Daily Planet</h1><p>x</p>", [
			"Markets fall again | The Daily Planet",
		]);
		expect(headings).toEqual(["h2:The Daily Planet"]);
	});

	it("skips an empty heading before it", () => {
		const { headings } = body(`<h2> </h2><h1>${headline}</h1><p>x</p>`, [
			`${headline} | Site`,
		]);
		expect(headings).toEqual([]);
	});

	it("matches with an NBSP before the separator", () => {
		const { headings } = body(`<h1>${headline}</h1>`, [
			`${headline}\u00a0| Site`,
		]);
		expect(headings).toEqual([]);
	});

	it("checks the first segment when there are two separators", () => {
		const { headings } = body("<h1>Alpha beta gamma</h1><p>x</p>", [
			"Alpha beta gamma - Delta | Site",
		]);
		expect(headings).toEqual([]);
	});

	it("a script or noscript before it does not block the rule", () => {
		const { headings } = body(
			`<script>var t = "x";</script><noscript>Enable JS</noscript><h1>${headline}</h1>`,
			[`${headline} | Site`],
		);
		expect(headings).toEqual([]);
	});

	it("an image-only heading (a logo) before it does not block the rule", () => {
		const { root, headings } = body(
			`<h1><a href="/"><img src="https://cdn.test/logo.png" alt="Site"></a></h1><h1>${headline}</h1><p>x</p>`,
			[`${headline} | Site`],
		);
		expect(headings).toEqual(["h2:"]);
		expect(root.querySelector("h2 img")).not.toBeNull();
	});

	it("an image before it does not block the rule", () => {
		const { headings } = body(
			`<img src="https://cdn.test/p.png"><h1>${headline}</h1>`,
			[`${headline} | Site`],
		);
		expect(headings).toEqual([]);
	});

	it("counts code points: 12 CJK characters drop, 11 do not", () => {
		const twelve = "一二三四五六七八九十百千";
		const eleven = "一二三四五六七八九十百";
		expect(body(`<h1>${twelve}</h1>`, [`${twelve} | Site`]).headings).toEqual(
			[],
		);
		expect(body(`<h1>${eleven}</h1>`, [`${eleven} | Site`]).headings).toEqual([
			`h2:${eleven}`,
		]);
	});

	it("counts emoji as one character each", () => {
		const emoji = "😀😀😀😀😀😀😀😀😀😀😀";
		expect(body(`<h1>${emoji}</h1>`, [`${emoji} | Site`]).headings).toEqual([
			`h2:${emoji}`,
		]);
	});
});

const LONG_INPUT_LIMIT_MS = 5_000;

describe("renderArticleBody — title with marks around it", () => {
	const title = "Principles of Loop Engineering";
	const drops = (html: string, titles: string[] = [title]) =>
		body(`${html}<p>x</p>`, titles).headings;

	it("drops the jonathannen shape: a «<» link before the title", () => {
		expect(drops(`<h1><a href="/">&lt;</a> ${title}</h1>`)).toEqual([]);
	});

	it.each([
		["pilcrow after", `<h1>${title}<a href="#t">¶</a></h1>`],
		["hash before, in a link", `<h1><a href="#t">#</a> ${title}</h1>`],
		["hash glued after", `<h1>${title}<a href="#t">#</a></h1>`],
		["link emoji before", `<h1><a href="#t">🔗</a> ${title}</h1>`],
		["link emoji with U+FE0F", `<h1><a href="#t">🔗\uFE0F</a> ${title}</h1>`],
		["guillemets", `<h1>«${title}»</h1>`],
		["straight quotes", `<h1>"${title}"</h1>`],
		["section sign and space", `<h1>§ ${title}</h1>`],
		["leading plus signs", `<h1>++${title}</h1>`],
	])("drops the first heading — %s", (_, html) => {
		expect(drops(html)).toEqual([]);
	});

	it("drops «Headline ¶» for the title «Headline | Site»", () => {
		expect(drops(`<h1>${title} ¶</h1>`, [`${title} | Site`])).toEqual([]);
	});

	it("drops a heading with a mark when the title has marks too", () => {
		expect(drops(`<h1>${title}</h1>`, [`«${title}»`])).toEqual([]);
	});

	it("keeps a marked heading after some text", () => {
		const { headings } = body(`<p>Lead</p><h1># ${title}</h1>`, [title]);
		expect(headings).toEqual([`h2:# ${title}`]);
	});

	it("keeps a marked heading that is not the first one", () => {
		const { headings } = body(`<h2>Intro</h2><h2>${title} ¶</h2>`, [title]);
		expect(headings).toEqual(["h2:Intro", `h2:${title} ¶`]);
	});

	it("keeps a marked heading under 12 characters after trimming", () => {
		expect(drops("<h1># Short one</h1>", ["Short one"])).toEqual([
			"h2:# Short one",
		]);
	});

	it.each([`${title}: part 2`, `${title} 2`])(
		"keeps the title plus a word — %s",
		(heading) => {
			expect(drops(`<h1>${heading}</h1>`)).toEqual([`h2:${heading}`]);
		},
	);

	it("keeps a heading of marks only unless it equals the title", () => {
		expect(drops("<h1>##</h1>", ["…"])).toEqual(["h2:##"]);
		expect(drops("<h1>##</h1>", ["#"])).toEqual(["h2:##"]);
		// The exact rule, as before
		expect(drops("<h1>#</h1>", ["#"])).toEqual([]);
	});

	it("keeps inner punctuation: «T. Again» is not «T Again»", () => {
		expect(
			drops("<h1>Markets fall. Again</h1>", ["Markets fall Again"]),
		).toEqual(["h2:Markets fall. Again"]);
	});

	describe("a +, # or % run right after a letter stays part of the text", () => {
		const lang = "Programming in C";

		it.each([
			[`${lang}++`, `${lang}#`],
			[`${lang}++`, `${lang}+`],
			[`${lang}#`, `${lang}++`],
			["Growth of 100%", "Growth of 100"],
		])("keeps «%s» for the title «%s»", (heading, t) => {
			expect(drops(`<h1>${heading}</h1>`, [t])).toEqual([`h2:${heading}`]);
		});

		it.each([
			[`${lang}#!`, `${lang}#`],
			[`${lang}++ ¶`, `${lang}++`],
			[`${lang}++`, `${lang}++ ¶`],
			["Growth of 100% #", "Growth of 100%"],
		])("drops «%s» for the title «%s»", (heading, t) => {
			expect(drops(`<h1>${heading}</h1>`, [t])).toEqual([]);
		});
	});

	it("keeps the site-suffix rule as it was: length counts before trimming", () => {
		expect(drops("<h1>headline!!!!!!</h1>", ["Headline!!!!!! | Site"])).toEqual(
			[],
		);
		expect(drops("<h1>headline??</h1>", ["Headline?? | Site"])).toEqual([
			"h2:headline??",
		]);
	});

	it("counts code points after trimming: 12 CJK drop, 11 do not", () => {
		const twelve = "一二三四五六七八九十百千";
		const eleven = "一二三四五六七八九十百";
		expect(drops(`<h1>「${twelve}」</h1>`, [twelve])).toEqual([]);
		expect(drops(`<h1>「${eleven}」</h1>`, [eleven])).toEqual([
			`h2:「${eleven}」`,
		]);
	});

	it("trims emoji at the edges but keeps them inside", () => {
		const inner = "Cats 😀 and dogs today";
		expect(drops(`<h1>😀 ${inner} 😀</h1>`, [inner])).toEqual([]);
		expect(drops(`<h1>${inner}</h1>`, ["Cats and dogs today"])).toEqual([
			`h2:${inner}`,
		]);
	});

	it.each([
		["a letter then marks", `a${"!".repeat(200_000)}`],
		["marks and spaces then a letter", `${"! ".repeat(100_000)}a`],
		["marks then a letter at the very end", `${"!".repeat(200_000)}a`],
		["a letter then plus signs", `a${"+".repeat(200_000)}`],
	])("finishes fast on a long heading — %s", (_, heading) => {
		// Loose on purpose (a shared CI machine): a quadratic trim takes minutes at this size
		const started = performance.now();
		const { headings } = body(`<h1>${heading}</h1><p>x</p>`, [
			"a",
			`${heading.slice(0, 5)} | Site`,
		]);
		expect(headings).toHaveLength(1);
		expect(performance.now() - started).toBeLessThan(LONG_INPUT_LIMIT_MS);
	});
});

describe("renderArticleBody — heading levels", () => {
	const levels = (html: string, titles: string[] = []) =>
		body(html, titles).headings.map((h) => h.split(":")[0]);

	it.each([
		["<h1>a</h1>", ["h2"]],
		["<h3>a</h3><h2>b</h2><h3>c</h3>", ["h2", "h2", "h3"]],
		["<h2>a</h2><h3>b</h3><h2>c</h2>", ["h2", "h3", "h2"]],
		["<h1>a</h1><h4>b</h4>", ["h2", "h3"]],
		["<h3>a</h3><h3>b</h3><h1>c</h1>", ["h2", "h2", "h2"]],
		["<h2>a</h2><h2>b</h2><h1>c</h1>", ["h2", "h2", "h2"]],
		["<h2>a</h2><h4>b</h4><h3>c</h3>", ["h2", "h3", "h3"]],
		["<h1>a</h1><h2>b</h2><h3>c</h3><h4>d</h4>", ["h2", "h3", "h4", "h4"]],
		["<h5>a</h5><h6>b</h6>", ["h2", "h3"]],
		["<div><section><h3>a</h3></section><h4>b</h4></div>", ["h2", "h3"]],
	])("%s → %j", (html, expected) => {
		expect(levels(html)).toEqual(expected);
	});

	it("does not render an empty heading, and it does not shift the next one", () => {
		expect(levels("<h2>a</h2><h3></h3><h3><a></a></h3><h2>b</h2>")).toEqual([
			"h2",
			"h2",
		]);
		expect(levels("<h2></h2><h4>a</h4>")).toEqual(["h2"]);
	});

	it("a dropped heading does not touch the stack", () => {
		expect(levels("<h1>Title</h1><h3>A</h3>", ["Title"])).toEqual(["h2"]);
		expect(levels("<h2>A</h2><h2>Title</h2><h3>B</h3>", ["Title"])).toEqual([
			"h2",
			"h3",
		]);
	});

	it("gives links and images only the attributes it sets", () => {
		const { root } = body(
			'<a href="https://x.test/" id="i" class="c" title="t" onclick="y()">l</a>' +
				'<img src="https://cdn.test/p.png" srcset="https://evil.test/a.png 2x" onerror="y()" class="c" alt="a">',
		);
		const names = (el: Element | null) =>
			Array.from(el?.attributes ?? [])
				.map((a) => a.name)
				.sort();
		expect(names(root.querySelector("a"))).toEqual(["href", "rel", "target"]);
		expect(names(root.querySelector("img"))).toEqual([
			"alt",
			"decoding",
			"loading",
			"referrerpolicy",
			"src",
			"style",
		]);
	});

	it("gives headings no attributes from the source", () => {
		const { root } = body('<h2 id="x" onclick="y()" class="z">a</h2>');
		expect(root.querySelector("h2")?.attributes).toHaveLength(0);
	});
});

describe("renderArticleBody — empty body", () => {
	it.each([
		["nothing", ""],
		["whitespace", "  \n\t "],
		["NBSP and zero-width", "<p>\u00a0\u200b\ufeff</p>"],
		["tags only", "<div><p></p><span></span></div>"],
		["br and hr only", "<p><br></p><hr>"],
		["style", "<style>p { color: red }</style>"],
		["script", "<script>alert(1)</script>"],
		// Inside a container, as bodies arrive: a leading <noscript> is parsed into <head>.
		["noscript", "<div><noscript><p>Enable JS</p></noscript></div>"],
		["template", "<template><p>x</p></template>"],
		["title only", "<h1>Title</h1>"],
		["http image only", '<img src="http://tracker.test/p.gif">'],
	])("is empty: %s", (_, html) => {
		expect(body(html, ["Title"]).isEmpty).toBe(true);
	});

	it("is not empty with an https image only", () => {
		const { root, isEmpty } = body('<img src="https://cdn.test/p.png">');
		expect(isEmpty).toBe(false);
		expect(root.querySelector("img")).not.toBeNull();
	});

	it("is not empty with text inside an unknown tag", () => {
		const { text, isEmpty } = body("<section><span>Hello</span></section>");
		expect(isEmpty).toBe(false);
		expect(text).toBe("Hello");
	});
});
