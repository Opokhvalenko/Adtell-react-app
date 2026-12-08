import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type VercelConfig = {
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
	const BACKEND = "https://addtell-backend.onrender.com";
	const toBackend = (config.rewrites ?? [])
		.filter((r) => r.destination.startsWith(BACKEND))
		.map((r) => r.source);

	it("only the paths the backend serves; a removed one would answer 404 through the site", () => {
		expect(toBackend.sort()).toEqual(
			["/api/:path*", "/create-lineitem", "/public/:path*"].sort(),
		);
	});

	it("everything else falls back to the app", () => {
		expect(config.rewrites?.at(-1)).toEqual({
			source: "/(.*)",
			destination: "/",
		});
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
			"/assets/tw-embed.css",
			"/assets/sub/dir-abcdefgh.js",
			"/assets/index-DEcv36sg.js.br",
			"/prebid/prebid.js",
			"/favicon.svg",
		]) {
			expect(matches(path), path).toBe(false);
		}
	});
});
