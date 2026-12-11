import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { config as middlewareConfig } from "../../middleware";

type VercelConfig = {
	regions?: string[];
	rewrites?: Array<{ source: string; destination: string }>;
	headers?: Array<{
		source: string;
		headers: Array<{ key: string; value: string }>;
	}>;
};

const config = JSON.parse(
	readFileSync(resolve(__dirname, "../../vercel.json"), "utf8"),
) as VercelConfig;

const site = config.headers?.find((h) => h.source === "/(.*)");
const header = (key: string) =>
	site?.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;

function directives(csp: string | undefined): Map<string, string> {
	return new Map(
		(csp ?? "")
			.split(";")
			.map((d) => d.trim())
			.filter(Boolean)
			.map((d) => {
				const [name, ...values] = d.split(/\s+/);
				return [name, values.join(" ")] as const;
			}),
	);
}

describe("production security headers (vercel.json)", () => {
	const csp = directives(header("Content-Security-Policy"));

	it("apply to every path, each header once (a second copy would not be checked here)", () => {
		expect(site).toBeDefined();
		const keys = (site?.headers ?? []).map((h) => h.key.toLowerCase());
		expect(new Set(keys).size).toBe(keys.length);
	});

	it("block plugins, <base> hijacking, foreign form targets and framing by other sites", () => {
		expect(csp.get("object-src")).toBe("'none'");
		expect(csp.get("base-uri")).toBe("'self'");
		expect(csp.get("form-action")).toBe("'self'");
		// 'self': the line-item form is embedded from the same origin
		expect(csp.get("frame-ancestors")).toBe("'self'");
		expect(header("X-Frame-Options")).toBe("SAMEORIGIN");
	});

	it("never allow plain http or eval for scripts", () => {
		expect(csp.has("upgrade-insecure-requests")).toBe(true);
		for (const [name, value] of csp) {
			expect(value, name).not.toMatch(/(^|\s)http:/);
		}
		expect(csp.get("script-src")).not.toContain("'unsafe-eval'");
		expect(csp.get("default-src")).toBe("'self'");
	});

	it("send the other baseline headers", () => {
		expect(header("X-Content-Type-Options")).toBe("nosniff");
		expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
		expect(header("Permissions-Policy")).toContain("camera=()");
		expect(header("Access-Control-Allow-Origin")).not.toBe("*");
	});
});

describe("rewrites to the backend (vercel.json)", () => {
	// The Frankfurt service, next to the database (the Oregon one took ~0.17 s per DB command)
	const BACKEND = "https://adtell-api.onrender.com";
	// Internal = a path on this site ("/…" but not "//host"); anything else leaves the site
	const external = (config.rewrites ?? []).filter(
		(r) => !/^\/(?!\/)/.test(r.destination),
	);

	it("only the paths the backend serves; a removed one would answer 404 through the site", () => {
		// Exact ordered pairs: a wrong host, a dropped `:path*`, a duplicate source
		// (Vercel uses the first match) or an extra external target fails here
		expect(external.map((r) => [r.source, r.destination])).toEqual([
			// SPIKE ONLY (fix/adtell-client-ip step 1): removed with the rewrite before merge
			["/spike-echo/:path*", "https://httpbin.org/anything/:path*"],
			["/api/:path*", `${BACKEND}/api/:path*`],
			["/create-lineitem", `${BACKEND}/create-lineitem`],
			["/public/:path*", `${BACKEND}/public/:path*`],
		]);
	});

	it("every path rewritten to the backend runs the edge middleware (sends the edge secret)", () => {
		// A rewrite without a matcher entry would reach the API without the secret and fall back
		// to one shared rate-limit bucket for every visitor
		expect([...middlewareConfig.matcher].sort()).toEqual(
			external.map((r) => r.source).sort(),
		);
	});

	it("the middleware runs in Frankfurt, next to the backend", () => {
		// The Hobby default region is Washington (iad1): every API call then crossed the Atlantic
		// twice (~+90 ms measured on the preview, 11.12)
		expect(config.regions).toEqual(["fra1"]);
		// `regions` applies to the Node runtime only; without it Vercel picks the edge runtime
		expect(middlewareConfig.runtime).toBe("nodejs");
	});

	it("the app fallback is the last rewrite, after the backend ones", () => {
		expect(config.rewrites?.at(-1)?.destination).toBe("/");
	});
});

describe("app fallback rewrite (vercel.json)", () => {
	const fallback = config.rewrites?.at(-1);
	// Vercel serves real files before rewrites; this rule decides what a
	// MISSING path returns. With only unnamed groups the source is a plain regexp.
	// Vercel matches it case-sensitively (preview deploy of PR #99, 09.12.2026:
	// `/ASSETS/x` loads the app). This models the regexp only; a change in how Vercel
	// matches shows up on a deploy, not here. The query string is never part of the match.
	const toApp = (path: string) =>
		fallback !== undefined && new RegExp(`^${fallback.source}$`).test(path);

	it.each([
		"/",
		"/login",
		"/register",
		"/advertise",
		"/stats",
		"/stats/",
		"/ads/create",
		"/ads/demo",
		"/news/68e2cf52a1b2c3d4e5f60718",
		"/news/68e2cf52a1b2c3d4e5f60718/modal",
		"/unknown-page",
		"/новини",
		"//double-slash",
		// a dot only counts in the last segment
		"/foo.bar/",
		// folder names without a slash are harmless: the app shows its 404 page
		"/assets",
		"/images",
		"/fonts",
		"/prebid",
		// folder prefixes are case-sensitive; built files are lowercase, so an
		// upper-case folder without an extension gets the app's HTML (status 200,
		// the client-side not-found view)
		"/ASSETS/no-extension",
		"/Assets/x",
		"/IMAGES/x",
		"/Fonts/x",
	])("client route %s loads the app", (path) => {
		expect(toApp(path)).toBe(true);
	});

	// Real files are served before rewrites; a missing one now gets a 404
	// instead of the app's HTML with status 200
	it.each([
		"/assets/missing-123.js",
		"/assets/index-DEcv36sg.css",
		"/assets/no-extension",
		// the extension rule ignores case; only the folder prefixes are case-sensitive
		"/ASSETS/missing-123.js",
		"/FAVICON.ICO",
		"/images/",
		"/images/og-image.png",
		"/fonts/inter.woff2",
		"/prebid/prebid.js",
		"/robots.txt",
		"/sitemap.xml",
		"/favicon.ico",
		"/site.webmanifest",
		"/.env",
		"/wp-login.php",
		"/файл.png",
	])("file or asset path %s is not swallowed by the app", (path) => {
		expect(toApp(path)).toBe(false);
	});
});

describe("long cache for hashed build files (vercel.json)", () => {
	const IMMUTABLE = "public, max-age=31536000, immutable";
	const cached = (config.headers ?? []).filter((h) =>
		h.headers.some(
			(x) => x.key.toLowerCase() === "cache-control" && x.value === IMMUTABLE,
		),
	);
	// Vercel sources are path-to-regexp; with only unnamed groups they are plain regexps
	const matches = (path: string) =>
		cached.some((h) => new RegExp(`^${h.source}$`).test(path));

	it("Vite's hashed js and css are cached for a year", () => {
		expect(matches("/assets/index-DEcv36sg.js")).toBe(true);
		expect(matches("/assets/vendor-ugeXmJ6N.js")).toBe(true);
		expect(matches("/assets/CreateAdShadow--WBbvwt6.js")).toBe(true);
		expect(matches("/assets/index-Bq1_x9Zz.css")).toBe(true);
	});

	it("files without a content hash are never immutable", () => {
		for (const path of [
			"/",
			"/index.html",
			"/stats",
			"/assets/legacy.css",
			"/assets/sub/dir-abcdefgh.js",
			"/assets/index-DEcv36sg.js.br",
			"/prebid/prebid.js",
			"/favicon.svg",
		]) {
			expect(matches(path), path).toBe(false);
		}
	});
});
