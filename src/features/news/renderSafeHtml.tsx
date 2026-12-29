import type { JSX } from "react";
import { createElement, Fragment } from "react";
import { toHttpUrl } from "@/lib/url";
import { ArticleTable } from "./ArticleTable";
import {
	cellSpans,
	isBetweenTableParts,
	TABLE_TAGS,
} from "./articleTableRules";
import { CodeBlock } from "./CodeBlock";

type Rendered = JSX.Element | string;

export type ArticleBody = {
	nodes: Rendered[];
	/** No readable text and no image was rendered: the page shows its empty state. */
	isEmpty: boolean;
};

type ArticleBodyOptions = {
	/** The page the HTML came from: relative addresses resolve against it. */
	articleUrl?: string;
	/** Titles the page already shows (card title, server title). Never the «Untitled» fallback. */
	titles: readonly string[];
};

const ALLOWED = new Set<string>([
	"p",
	"a",
	"em",
	"strong",
	"ul",
	"ol",
	"li",
	"blockquote",
	"pre",
	"code",
	"br",
	"hr",
	"img",
	...TABLE_TAGS,
]);

/**
 * Dropped with everything inside: their text is code, a fallback or form UI, not story.
 * (`template` keeps its children in `.content`; listed so the intent is explicit.)
 */
const SKIPPED = new Set([
	"script",
	"style",
	"noscript",
	"template",
	"title",
	"textarea",
	"select",
	"iframe",
	"object",
	"noembed",
	"noframes",
	"svg",
]);

const HEADING = /^h([1-6])$/;

/** The page title is the `<h1>`, so body headings start at `h2`… */
const FIRST_BODY_HEADING_LEVEL = 2;
/** …and stop here: a 4th level in a news story is rare, the reading order stays right. */
const MAX_BODY_HEADING_LEVEL = 4;

/**
 * A heading shorter than this is not dropped by the site-suffix rule: a short first
 * segment («Trump», «News») is too likely to be a section name.
 */
const MIN_SUFFIX_HEADLINE_LENGTH = 12;

/**
 * The same guard for the edge-mark rule, counted after the marks are trimmed (the suffix
 * rule above counts before), so «# News» never stands for a title.
 */
const MIN_LOOSE_HEADLINE_LENGTH = 12;

/** Punctuation, symbols, spaces and emoji variation selectors: a permalink mark or quotes. */
const EDGE_MARK = /^(?:[\p{P}\p{S}\s]|\uFE0E|\uFE0F)$/u;
/** Kept at the end right after a letter or digit: «C++», «C#», «100%» are part of the text. */
const TAIL_MARK = /^[+#%]$/;
const LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;
/** A lone «#» glued to the title is a permalink («Title#»), not «C#». */
const PERMALINK_TAIL = "#";

const INVISIBLE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const TITLE_SEPARATOR = / [|\-\u2013\u2014] /g;

const toOneLine = (text: string): string =>
	text.replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
const isBlank = (text: string): boolean => toOneLine(text) === "";

/** Same text for a reader: NFKC, straight quotes, no invisible characters, one space, lower case. */
export function normalizeTitle(value: string): string {
	return value
		.normalize("NFKC")
		.replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
		.replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
		.replace(INVISIBLE, "")
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();
}

type EdgeTrimmed = { core: string; tail: string };

/**
 * Splits off the marks around a normalized title: everything at the start; at the end,
 * marks and spaces, except a `+#%` run right after a letter or digit, which becomes `tail`.
 * One pass from each end over code points: linear on any input (no regex backtracking).
 */
function splitEdgeMarks(normalized: string): EdgeTrimmed {
	const points = [...normalized];
	let end = points.length;
	let tailStart = end;
	while (end > 0) {
		const point = points[end - 1] ?? "";
		if (TAIL_MARK.test(point)) {
			let runStart = end - 1;
			while (runStart > 0 && TAIL_MARK.test(points[runStart - 1] ?? "")) {
				runStart -= 1;
			}
			if (runStart > 0 && LETTER_OR_DIGIT.test(points[runStart - 1] ?? "")) {
				tailStart = runStart;
				break;
			}
			end = runStart;
			tailStart = end;
		} else if (EDGE_MARK.test(point)) {
			end -= 1;
			tailStart = end;
		} else {
			break;
		}
	}
	let start = 0;
	while (start < tailStart && EDGE_MARK.test(points[start] ?? "")) start += 1;
	return {
		core: points.slice(start, tailStart).join(""),
		tail: points.slice(tailStart, end).join(""),
	};
}

/** Same title once the edge marks are gone; a glued «#» permalink also counts. */
function sameWithoutEdgeMarks(a: EdgeTrimmed, b: EdgeTrimmed): boolean {
	if (a.core !== b.core) return false;
	if (a.tail === b.tail) return true;
	const isPermalink = (x: string, y: string) =>
		x === "" && y === PERMALINK_TAIL;
	return isPermalink(a.tail, b.tail) || isPermalink(b.tail, a.tail);
}

/** «Headline | Site» → «Headline» (without the last segment) and the first segment. */
function headlineCandidates(normalizedTitle: string): string[] {
	const separators = [...normalizedTitle.matchAll(TITLE_SEPARATOR)];
	const first = separators.at(0);
	const last = separators.at(-1);
	if (!first || !last) return [];
	return [
		normalizedTitle.slice(0, last.index),
		normalizedTitle.slice(0, first.index),
	];
}

/**
 * Turns article HTML into React elements from an allowlist of tags — never `innerHTML`.
 * Links must be http(s); images must be https (no mixed content or tracking over plain http).
 * Relative addresses resolve against `articleUrl` (the page the HTML came from), never against
 * this app; without it they are dropped.
 *
 * Headings: the first one that repeats a title is dropped (the page already shows it as `<h1>`):
 * any heading equal to a title, or the first heading (no text before it) equal to «Headline» of
 * «Headline | Site» or equal to a title once marks at its edges are trimmed («# Title», «Title ¶»).
 * The rest are renumbered from `h2` without skipping a level, at most `h4`.
 */
export function renderArticleBody(
	html: string,
	{ articleUrl, titles }: ArticleBodyOptions,
): ArticleBody {
	// The explicit <body> keeps a leading <style>/<script>/<noscript> in the body (where it is
	// skipped) instead of letting the parser move it into <head> or unwrap its fallback. Without
	// the doctype the parser leaves a table inside the open <p> before it, which React reports.
	const doc = new DOMParser().parseFromString(
		`<!doctype html><body>${html}`,
		"text/html",
	);

	const toSafeUrl = (value: string | null) => toHttpUrl(value, articleUrl);
	const safeImageSrc = (el: Element): string | null => {
		const src = toSafeUrl(el.getAttribute("src"));
		return src?.startsWith("https:") ? src : null;
	};

	/** Readable text of a node and whether it holds a shown image; skipped tags count as nothing. */
	const scan = (node: Node): { text: string; hasImage: boolean } => {
		if (node.nodeType === Node.TEXT_NODE) {
			return { text: node.textContent ?? "", hasImage: false };
		}
		if (node.nodeType !== Node.ELEMENT_NODE)
			return { text: "", hasImage: false };
		const el = node as Element;
		const tag = el.tagName.toLowerCase();
		if (SKIPPED.has(tag)) return { text: "", hasImage: false };
		if (tag === "img") return { text: "", hasImage: safeImageSrc(el) !== null };
		if (tag === "br") return { text: " ", hasImage: false };
		let text = "";
		let hasImage = false;
		for (const child of Array.from(node.childNodes)) {
			const part = scan(child);
			text += part.text;
			hasImage ||= part.hasImage;
		}
		return { text, hasImage };
	};

	/** The table's own caption in one line, "" without readable text. */
	const captionText = (table: Element): string => {
		const caption = table.querySelector(":scope > caption");
		return caption ? toOneLine(scan(caption).text) : "";
	};

	const isEmptyElement = (el: Element): boolean => {
		const { text, hasImage } = scan(el);
		return isBlank(text) && !hasImage;
	};

	const findRepeatedTitle = (): Element | null => {
		const normalized = titles.map(normalizeTitle).filter((t) => t !== "");
		if (normalized.length === 0) return null;
		const exact = new Set(normalized);
		const candidates = new Set(normalized.flatMap(headlineCandidates));
		// A title of marks only has an empty core: it never matches, as the heading's core
		// must be MIN_LOOSE_HEADLINE_LENGTH long
		const loose = [...normalized, ...candidates].map(splitEdgeMarks);

		let seenText = false;
		let seenHeading = false;
		let found: Element | null = null;

		const walk = (node: Node): void => {
			if (found) return;
			if (node.nodeType === Node.TEXT_NODE) {
				if (!isBlank(node.textContent ?? "")) seenText = true;
				return;
			}
			if (node.nodeType !== Node.ELEMENT_NODE) return;
			const el = node as Element;
			const tag = el.tagName.toLowerCase();
			if (SKIPPED.has(tag)) return;
			// Only a heading with text takes part: an image-only heading (a site logo) is no
			// more readable text than an image in a paragraph, so it does not block the rule.
			const headingText = HEADING.test(tag) ? scan(el).text : "";
			if (!isBlank(headingText)) {
				const text = normalizeTitle(headingText);
				const isFirst = !seenHeading && !seenText;
				seenHeading = true;
				if (exact.has(text)) {
					found = el;
					return;
				}
				if (
					isFirst &&
					[...text].length >= MIN_SUFFIX_HEADLINE_LENGTH &&
					candidates.has(text)
				) {
					found = el;
					return;
				}
				if (isFirst) {
					const trimmed = splitEdgeMarks(text);
					if (
						[...trimmed.core].length >= MIN_LOOSE_HEADLINE_LENGTH &&
						loose.some((t) => sameWithoutEdgeMarks(trimmed, t))
					) {
						found = el;
						return;
					}
				}
			}
			for (const child of Array.from(node.childNodes)) walk(child);
		};

		walk(doc.body);
		return found;
	};

	const repeatedTitle = findRepeatedTitle();
	const openHeadings: number[] = [];
	let hasContent = false;

	const childrenOf = (node: Node, keyBase: string): Rendered[] =>
		Array.from(node.childNodes)
			.map((n, i) => toElement(n, `${keyBase}-${i}`))
			.filter((x): x is Rendered => x !== null && x !== "");

	/** Keeps the shown images of a dropped heading, so no picture is lost with its text. */
	const imagesOf = (node: Node, keyBase: string): Rendered[] =>
		Array.from(node.childNodes).flatMap((n, i) => {
			if (n.nodeType !== Node.ELEMENT_NODE) return [];
			const el = n as Element;
			const tag = el.tagName.toLowerCase();
			if (SKIPPED.has(tag)) return [];
			if (tag === "img") {
				const image = toElement(el, `${keyBase}-${i}`);
				return image === null ? [] : [image];
			}
			return imagesOf(el, `${keyBase}-${i}`);
		});

	const headingLevel = (inputLevel: number): number => {
		while ((openHeadings.at(-1) ?? 0) >= inputLevel) openHeadings.pop();
		openHeadings.push(inputLevel);
		return Math.min(
			FIRST_BODY_HEADING_LEVEL + openHeadings.length - 1,
			MAX_BODY_HEADING_LEVEL,
		);
	};

	const toElement = (node: Node, key: string): Rendered | null => {
		if (node.nodeType === Node.TEXT_NODE) {
			if (isBetweenTableParts(node)) return null;
			const text = node.textContent ?? "";
			if (!isBlank(text)) hasContent = true;
			return text;
		}
		if (node.nodeType !== Node.ELEMENT_NODE) {
			return null;
		}

		const el = node as HTMLElement;
		const tag = el.tagName.toLowerCase();

		if (SKIPPED.has(tag)) return null;

		const heading = HEADING.exec(tag);
		if (heading) {
			if (el === repeatedTitle) {
				const images = imagesOf(el, key);
				return images.length > 0
					? createElement(Fragment, { key }, ...images)
					: null;
			}
			if (isEmptyElement(el)) return null;
			const level = headingLevel(Number(heading[1]));
			return createElement(`h${level}`, { key }, ...childrenOf(el, key));
		}

		if (!ALLOWED.has(tag)) {
			return createElement(Fragment, { key }, ...childrenOf(el, key));
		}

		const props: Record<string, unknown> = { key };

		if (tag === "a") {
			const href = toSafeUrl(el.getAttribute("href"));
			if (href) {
				props.href = href;
				props.target = "_blank";
				props.rel = "noopener noreferrer";
			}
		}

		if (tag === "img") {
			const src = safeImageSrc(el);
			if (!src) return null;
			props.src = src;
			props.alt = el.getAttribute("alt") ?? "";
			props.loading = "lazy";
			props.decoding = "async";
			// The image host learns nothing about the reader's page
			props.referrerPolicy = "no-referrer";
			props.style = { maxWidth: "100%", height: "auto", borderRadius: "8px" };
			hasContent = true;
		}

		if (tag === "table") {
			const caption = captionText(el);
			return createElement(
				ArticleTable,
				{ key, caption },
				...childrenOf(el, key),
			);
		}

		if (tag === "th" || tag === "td") {
			// An empty corner cell heads nothing: as a <th> it would be a header without a name
			const cell = tag === "th" && isEmptyElement(el) ? "td" : tag;
			return createElement(
				cell,
				{ key, ...cellSpans(el) },
				...childrenOf(el, key),
			);
		}

		return createElement(
			tag === "pre" ? CodeBlock : tag,
			props,
			...childrenOf(el, key),
		);
	};

	const nodes = childrenOf(doc.body, "root");
	return { nodes, isEmpty: !hasContent };
}

/** The article body without title handling (kept for callers that only need safe HTML). */
export function renderSafeHtml(html: string, articleUrl?: string): Rendered[] {
	return renderArticleBody(html, { articleUrl, titles: [] }).nodes;
}
