import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HeaderRule } from "../../config/vercelHeaders";
import { fetchFeed } from "../lib/api";

/**
 * Home's `Link` response header makes the browser start the feed request before any JS runs.
 * The browser hands that response to the app's `fetch` only when URL, mode and credentials match.
 */
const { headers: RULES = [] } = JSON.parse(
	readFileSync(resolve(__dirname, "../../vercel.json"), "utf8"),
) as { headers?: HeaderRule[] };

const LINK = "link";

/** Every `Link` value a path gets, one per matching rule. */
const linkValues = (path: string): string[] =>
	RULES.filter((rule) => new RegExp(`^${rule.source}$`).test(path)).flatMap(
		(rule) =>
			rule.headers
				.filter((h) => h.key.toLowerCase() === LINK)
				.map((h) => h.value),
	);

/** A `Link` value: `<url>; key=value; …`. A target without `<…>` is ignored by browsers. */
function parseLink(value: string) {
	const [target = "", ...rest] = value.split(";").map((part) => part.trim());
	const params = new Map(
		rest.map((part) => {
			const [key = "", val = ""] = part.split("=");
			return [key.trim(), val.trim()] as const;
		}),
	);
	return { url: /^<([^>]+)>$/.exec(target)?.[1], params };
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("Home preloads the feed", () => {
	it("gets one Link header that preloads a fetch with the session cookies", () => {
		const values = linkValues("/");
		expect(values).toHaveLength(1);
		const { params } = parseLink(values[0] ?? "");
		expect(params.get("rel")).toBe("preload");
		expect(params.get("as")).toBe("fetch");
		// `use-credentials` = credentials `include`, as `apiFetch` sends; anything else is a second request
		expect(params.get("crossorigin")).toBe("use-credentials");
	});

	it("preloads the very request the app sends for the feed", async () => {
		const fetchSpy = vi.fn(async () => Response.json({ items: [] }));
		vi.stubGlobal("fetch", fetchSpy);
		await fetchFeed();

		const { url } = parseLink(linkValues("/")[0] ?? "");
		expect(url).toBeDefined();
		// The same URL, a plain GET, no extra headers, the cookies: what the preload asked for
		expect(fetchSpy).toHaveBeenCalledExactlyOnceWith(url, {
			credentials: "include",
		});
	});

	it.each([
		"/news/abc",
		"/stats",
		"/advertise",
		"/login",
		"/about",
		"/api/feed",
		"/index.html",
	])("%s: no preload, the page may not need the feed", (path) => {
		expect(linkValues(path)).toEqual([]);
	});
});
