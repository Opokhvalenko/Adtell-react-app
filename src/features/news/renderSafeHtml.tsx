import type { JSX } from "react";
import { createElement, Fragment } from "react";
import { toHttpUrl } from "@/lib/url";

/**
 * Turns article HTML into React elements from an allowlist of tags — never `innerHTML`.
 * Links must be http(s); images must be https (no mixed content or tracking over plain http).
 * Relative addresses resolve against `articleUrl` (the page the HTML came from), never against
 * this app; without it they are dropped.
 */
export function renderSafeHtml(html: string, articleUrl?: string) {
	const allowed = new Set([
		"p",
		"a",
		"em",
		"strong",
		"ul",
		"ol",
		"li",
		"h1",
		"h2",
		"h3",
		"blockquote",
		"pre",
		"code",
		"br",
		"hr",
		"img",
	]);

	const doc = new DOMParser().parseFromString(html, "text/html");

	const toSafeUrl = (value: string | null) => toHttpUrl(value, articleUrl);

	const isRenderable = (
		x: JSX.Element | string | null | "",
	): x is JSX.Element | string => x !== null && x !== "";

	const childrenOf = (node: Node, keyBase: string): (JSX.Element | string)[] =>
		Array.from(node.childNodes)
			.map((n, i) => toElement(n, `${keyBase}-${i}`))
			.filter(isRenderable);

	const toElement = (node: Node, key: string): JSX.Element | string | null => {
		if (node.nodeType === Node.TEXT_NODE) {
			return node.textContent ?? "";
		}
		if (node.nodeType !== Node.ELEMENT_NODE) {
			return null;
		}

		const el = node as HTMLElement;
		const tag = el.tagName.toLowerCase();

		if (!allowed.has(tag)) {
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
			const src = toSafeUrl(el.getAttribute("src"));
			if (src?.startsWith("https:")) {
				props.src = src;
				props.alt = el.getAttribute("alt") ?? "";
				props.loading = "lazy";
				props.decoding = "async";
				props.style = { maxWidth: "100%", height: "auto", borderRadius: "8px" };
			} else {
				return null;
			}
		}

		return createElement(tag, props, ...childrenOf(el, key));
	};

	return childrenOf(doc.body, "root");
}
