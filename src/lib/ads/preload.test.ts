import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isValidElement } from "react";
import { matchRoutes, type RouteObject } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import ReaderLayout from "@/components/ReaderLayout";
import { routes } from "@/routes/AppRoutes";
import {
	isPrebidPage,
	PREBID_FILE,
	PREBID_PAGES,
	preloadPrebid,
} from "./preload";

/** Read as text: importing the ad module would run its page set-up in the test. */
const AUCTION_MODULE = readFileSync(
	resolve(__dirname, "../../../modules/prebid.auction.js"),
	"utf8",
);

function preloadLinks(): HTMLLinkElement[] {
	return [
		...document.head.querySelectorAll<HTMLLinkElement>('link[rel="preload"]'),
	];
}

function openAt(path: string): void {
	window.history.replaceState(null, "", path);
}

describe("isPrebidPage", () => {
	it.each([
		["/", true],
		["/news/42", true],
		["/news/42/", true],
		["/News/42", true],
		["/news/%D0%B0", true],
		["/news/a%2Fb", true],
		["/news/%E0%A4%A", true],
		["/news", false],
		["/news/", false],
		["/news/1/extra", false],
		["/newsletter", false],
		["/login", false],
		["/register", false],
		["/advertise", false],
		["/Advertise/", false],
		["/about", true],
		["/privacy", false],
		["/no-such-page", false],
		["/stats", false],
		["/ads/create", false],
		["/ads/mine", false],
		["/ads/demo", false],
		["/ads/debug", false],
	])("%s → %s", (path, expected) => {
		expect(isPrebidPage(path)).toBe(expected);
	});
});

describe("preloadPrebid", () => {
	afterEach(() => {
		for (const link of preloadLinks()) link.remove();
		openAt("/");
	});

	it.each(["/", "/news/42"])(
		"on %s adds one preload of the Prebid file",
		(path) => {
			openAt(path);
			preloadPrebid(document);

			const links = preloadLinks();
			expect(links).toHaveLength(1);
			const [link] = links;
			expect(link?.getAttribute("href")).toBe(PREBID_FILE);
			expect(link?.getAttribute("as")).toBe("script");
			// Any of these on one side only would make the browser download the file twice
			expect(link?.hasAttribute("crossorigin")).toBe(false);
			expect(link?.hasAttribute("integrity")).toBe(false);
		},
	);

	it("ignores the query and the hash", () => {
		openAt("/news/42?utm_source=x#comments");
		preloadPrebid(document);
		expect(preloadLinks()).toHaveLength(1);
	});

	it("adds nothing on a page without ad slots", () => {
		for (const path of ["/login", "/privacy", "/no-such-page", "/stats"]) {
			openAt(path);
			preloadPrebid(document);
		}
		expect(preloadLinks()).toHaveLength(0);
	});

	it("a second call adds no second link", () => {
		openAt("/");
		preloadPrebid(document);
		preloadPrebid(document);
		expect(preloadLinks()).toHaveLength(1);
	});
});

describe("the preload matches what the ad module loads", () => {
	it("the same URL as PREBID_SRC", () => {
		const src = AUCTION_MODULE.match(/const PREBID_SRC = "([^"]+)";/)?.[1];
		expect(src).toBe(PREBID_FILE);
	});

	it("loadScript adds no crossorigin or integrity, and uses the URL as given", () => {
		const body = AUCTION_MODULE.match(
			/function loadScript\(src, id\) \{[\s\S]*?\n\}/,
		)?.[0];
		expect(body, "loadScript not found").toBeDefined();
		expect(body).toContain("s.src = src;");
		expect(body).not.toMatch(/crossOrigin|crossorigin|integrity/);
	});
});

/** A path the route pattern matches: each `:param` filled in, a splat as a page that does not exist. */
function samplePath(pattern: string): string {
	return `/${pattern}`
		.replace(/:[^/]+/g, "42")
		.replace(/\*$/, "no-such-page")
		.replace(/\/+/g, "/");
}

function routePatterns(list: RouteObject[], parent = ""): string[] {
	return list.flatMap((route) => {
		const here = route.index
			? parent
			: route.path
				? `${parent}/${route.path}`
				: parent;
		const own = route.index || route.path ? [here] : [];
		return [...own, ...routePatterns(route.children ?? [], here)];
	});
}

/**
 * Whether the page at `path` is a reader page with auction slots, read from the route tree the app
 * renders. Only `ReaderLayout` pages: Ad Demo also has slots, but it is a signed-in tool, not a first
 * page, and downloads Prebid itself when opened (e2e "a cold Ad Demo downloads Prebid once on open").
 * House slots (sign-in, Privacy, 404, the tools) never use Prebid.
 */
function hasAdSlots(path: string): boolean {
	const layout = matchRoutes(routes, path)
		?.map(({ route }) => route.element)
		.find(
			(element) => isValidElement(element) && element.type === ReaderLayout,
		);
	if (!isValidElement<{ ads?: "auction" | "house" }>(layout)) return false;
	return layout.props.ads !== "house";
}

/** Has auction slots, but no early download: see `PREBID_PAGES`. */
const NOT_PRELOADED = "/advertise";

describe("PREBID_PAGES follows the routes", () => {
	const paths = [...new Set(routePatterns(routes).map(samplePath))];

	it("covers every route of the app", () => {
		expect(paths).toEqual(
			expect.arrayContaining([
				"/",
				"/news/42",
				"/login",
				"/advertise",
				"/stats",
			]),
		);
	});

	it.each(paths)(
		"%s: preloaded exactly when its reader page has ad slots (except Advertise)",
		(path) => {
			expect(isPrebidPage(path)).toBe(
				hasAdSlots(path) && path !== NOT_PRELOADED,
			);
		},
	);

	it("Advertise still has auction slots, so its exception is still needed", () => {
		expect(hasAdSlots(NOT_PRELOADED)).toBe(true);
	});

	it("lists only pages with slots", () => {
		for (const pattern of PREBID_PAGES)
			expect(hasAdSlots(samplePath(pattern))).toBe(true);
	});
});
