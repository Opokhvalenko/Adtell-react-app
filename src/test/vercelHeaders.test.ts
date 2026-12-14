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

type HeaderRule = NonNullable<VercelConfig["headers"]>[number];

/**
 * Every `headers` rule whose source matches the path, as Vercel applies them (all matching
 * rules, in order). With only unnamed groups a Vercel source is a plain regexp, matched
 * case-sensitively and without the query string.
 */
const rulesFor = (path: string): HeaderRule[] =>
	(config.headers ?? []).filter((h) => new RegExp(`^${h.source}$`).test(path));

/** All values a path gets for one header, one per matching rule. */
const headerValues = (path: string, key: string): string[] =>
	rulesFor(path).flatMap((rule) =>
		rule.headers
			.filter((h) => h.key.toLowerCase() === key.toLowerCase())
			.map((h) => h.value),
	);

/** The one value of a header on a path; fails the test if the path gets it twice. */
function header(path: string, key: string): string | undefined {
	const values = headerValues(path, key);
	expect(values.length, `${key} on ${path}`).toBeLessThanOrEqual(1);
	return values[0];
}

const CSP = "Content-Security-Policy";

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

const sources = (value: string | undefined): string[] =>
	(value ?? "").split(/\s+/).filter(Boolean);

/** The app's own pages and files. */
const SPA_PATHS = [
	"/",
	"/login",
	"/news/68e2cf52a1b2c3d4e5f60718",
	"/stats",
	"/assets/index-DEcv36sg.js",
	"/prebid/prebid.js",
	"/uploads/x.png",
	// not the ad frame: Vercel matches case-sensitively, and a trailing slash is another path
	"/AD-FRAME.HTML",
	"/ad-frame.html/",
	"/ad-frame.htmlx",
	// not the backend paths either
	"/apis",
	"/create-lineitem/x",
	"/publication",
];
/** Proxied to the backend, which sends its own CSP (see the line-item rule for the exception). */
const BACKEND_PATHS = [
	"/api",
	"/api/",
	"/api/health",
	"/api/news/x",
	"/public",
	"/public/",
	"/public/x.css",
];
const AD_FRAME = "/ad-frame.html";
/**
 * The production origin, written in two vercel.json rules (it cannot read env vars). It must
 * change with the primary domain; the tests below keep both rules on the same value.
 */
const SITE_ORIGIN = "https://adtell-react-app.vercel.app";
const LINE_ITEM = "/create-lineitem";
const ALL_PATHS = [...SPA_PATHS, ...BACKEND_PATHS, AD_FRAME, LINE_ITEM];

const spaCsp = directives(header("/", CSP));
const adCsp = directives(header(AD_FRAME, CSP));
const lineItemCsp = header(LINE_ITEM, CSP);

describe("which CSP each path gets (vercel.json)", () => {
	it.each(ALL_PATHS)(
		"%s gets at most one CSP (two would both be enforced)",
		(path) => {
			expect(headerValues(path, CSP).length).toBeLessThanOrEqual(1);
		},
	);

	it.each(SPA_PATHS)("%s gets the strict app CSP", (path) => {
		expect(header(path, CSP)).toBe(header("/", CSP));
	});

	it.each(BACKEND_PATHS)(
		"%s gets no CSP from the site: the backend's own one passes",
		(path) => {
			expect(headerValues(path, CSP)).toEqual([]);
		},
	);

	it("only the exact ad frame path gets the permissive creative policy", () => {
		const permissive = ALL_PATHS.filter((p) =>
			headerValues(p, CSP).some((v) => v.includes("'unsafe-inline'")),
		);
		expect(permissive.sort()).toEqual([AD_FRAME, LINE_ITEM].sort());
	});

	it.each(ALL_PATHS)("%s gets the baseline headers, each once", (path) => {
		expect(header(path, "X-Content-Type-Options")).toBe("nosniff");
		expect(header(path, "Referrer-Policy")).toBe(
			"strict-origin-when-cross-origin",
		);
		expect(header(path, "Permissions-Policy")).toContain("camera=()");
		// Vercel's own default, stated here so the repo never sends a weaker one
		expect(header(path, "Strict-Transport-Security")).toBe(
			"max-age=63072000; includeSubDomains; preload",
		);
	});

	// Vercel sends `Access-Control-Allow-Origin: *` on static files unless a rule sets one (preview
	// of PR #123, 14.12). The site's own files get its origin; proxied paths get none from the
	// site, because there it would overwrite the backend's CORS answer.
	it.each([...SPA_PATHS, AD_FRAME])(
		"%s allows only the site's own origin",
		(path) => {
			expect(header(path, "Access-Control-Allow-Origin")).toBe(SITE_ORIGIN);
		},
	);

	it.each([...BACKEND_PATHS, LINE_ITEM])(
		"%s gets no Access-Control-Allow-Origin from the site (the backend decides)",
		(path) => {
			expect(headerValues(path, "Access-Control-Allow-Origin")).toEqual([]);
		},
	);

	it("each rule sends a header at most once", () => {
		for (const rule of config.headers ?? []) {
			const keys = rule.headers.map((h) => h.key.toLowerCase());
			expect(new Set(keys).size, rule.source).toBe(keys.length);
		}
	});
});

describe("app CSP (vercel.json)", () => {
	it("runs only the site's own scripts and the hashed theme boot", () => {
		const script = sources(spaCsp.get("script-src"));
		expect(script[0]).toBe("'self'");
		for (const s of script.slice(1))
			expect(s).toMatch(/^'sha256-[A-Za-z0-9+/]+=*'$/);
		expect(script).not.toContain("'unsafe-inline'");
		expect(script).not.toContain("'unsafe-eval'");
		expect(script).not.toContain("https:");
		expect(spaCsp.get("style-src")).toBe("'self'");
	});

	it("still lets errors reach Sentry and bids reach the bidder", () => {
		const connect = sources(spaCsp.get("connect-src"));
		expect(connect).toContain("'self'");
		expect(connect).toContain("https://*.ingest.de.sentry.io");
		// The Adtelligent adapter rotates over three hosts (its endpoint list in
		// public/prebid/prebid.js: "ghb" + ["", 1, 2] + ".adtelligent.com")
		for (const host of ["ghb", "ghb1", "ghb2"]) {
			expect(connect).toContain(`https://${host}.adtelligent.com`);
		}
		expect(connect).not.toContain("https:");
	});

	it("frames only https documents: the ad frame, the line-item form, adUrl creatives", () => {
		expect(spaCsp.get("frame-src")).toBe("'self' https:");
		expect(spaCsp.get("media-src")).toBe("'self'");
		expect(spaCsp.get("worker-src")).toBe("'self'");
	});

	it("blocks plugins, <base> hijacking, foreign form targets and framing by other sites", () => {
		expect(spaCsp.get("default-src")).toBe("'self'");
		expect(spaCsp.get("object-src")).toBe("'none'");
		expect(spaCsp.get("base-uri")).toBe("'self'");
		expect(spaCsp.get("form-action")).toBe("'self'");
		// 'self': the line-item form is embedded from the same origin
		expect(spaCsp.get("frame-ancestors")).toBe("'self'");
		expect(header("/", "X-Frame-Options")).toBe("SAMEORIGIN");
		expect(header("/", "Cross-Origin-Opener-Policy")).toBe(
			"same-origin-allow-popups",
		);
	});
});

describe("ad frame CSP (vercel.json)", () => {
	it("forces an opaque origin itself, whatever the embedding page does", () => {
		const sandbox = sources(adCsp.get("sandbox"));
		expect(adCsp.has("sandbox")).toBe(true);
		expect(sandbox).not.toContain("allow-same-origin");
		expect(sandbox).not.toContain("allow-top-navigation");
		expect(sandbox.sort()).toEqual(
			[
				"allow-popups",
				"allow-popups-to-escape-sandbox",
				"allow-scripts",
			].sort(),
		);
	});

	it("lets creatives run their own markup over https only, and only inside our pages", () => {
		expect(adCsp.get("default-src")).toBe("'none'");
		expect(adCsp.get("object-src")).toBe("'none'");
		expect(adCsp.get("base-uri")).toBe("'none'");
		expect(adCsp.get("form-action")).toBe("'none'");
		expect(adCsp.get("frame-ancestors")).toBe("'self'");
		// an http:// image in a creative was upgraded under the page policy before; it still is
		expect(adCsp.has("upgrade-insecure-requests")).toBe(true);
	});
});

describe("line-item form CSP (vercel.json)", () => {
	it("is the backend's own page policy", () => {
		// A copy of `pageCsp` in addtell-parser backend/src/plugins/security-headers.plugin.ts:
		// Vercel replaces the backend's headers on proxied paths, so the policy that must win is
		// set here. A change on one side needs the other; scripts/check-live-headers.ts compares
		// the two on a deploy.
		expect(lineItemCsp).toBe(
			"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; upgrade-insecure-requests",
		);
		expect(header(LINE_ITEM, "X-Frame-Options")).toBe("SAMEORIGIN");
	});
});

describe("no policy allows plain http or eval (vercel.json)", () => {
	it.each(ALL_PATHS)("%s", (path) => {
		const csp = directives(header(path, CSP));
		for (const [name, value] of csp) {
			expect(value, name).not.toMatch(/(^|\s)http:/);
			expect(value, name).not.toContain("'unsafe-eval'");
		}
		if (csp.size > 0) expect(csp.has("upgrade-insecure-requests")).toBe(true);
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
			["/api/:path*", `${BACKEND}/api/:path*`],
			// `:path*` misses the bare trailing slash on Vercel (PR #123 preview: `/api/` got the
			// app shell without the app CSP), so it is rewritten on its own
			["/api/", `${BACKEND}/api/`],
			["/create-lineitem", `${BACKEND}/create-lineitem`],
			["/public/:path*", `${BACKEND}/public/:path*`],
			["/public/", `${BACKEND}/public/`],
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

	// Backend prefixes never get the app shell: it would arrive without the app CSP, because the
	// header rules leave these paths to the backend. If a rewrite above misses one, Vercel
	// answers 404 instead. The api/public part matches the header rule (`api(?:/|$)`, bare form too)
	it.each(["/api", "/api/", "/api/x", "/public", "/public/", "/public/x"])(
		"backend path %s is not swallowed by the app",
		(path) => {
			expect(toApp(path)).toBe(false);
		},
	);

	it.each(["/apis", "/publication", "/api-docs"])(
		"%s only shares a prefix with a backend path and loads the app",
		(path) => {
			expect(toApp(path)).toBe(true);
		},
	);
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
