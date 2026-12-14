// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { PreviewServer } from "vite";
import { describe, expect, it } from "vitest";
import {
	type HeaderRule,
	headersForPath,
	vercelHeadersPreview,
} from "../../config/vercelHeaders";

const VERCEL_JSON = resolve(__dirname, "../../vercel.json");
const { headers: RULES = [] } = JSON.parse(
	readFileSync(VERCEL_JSON, "utf8"),
) as {
	headers?: HeaderRule[];
};
const CSP = "Content-Security-Policy";

type Middleware = (
	req: { url?: string },
	res: { setHeader: (key: string, value: string) => void },
	next: () => void,
) => void;

/** What the preview middleware sets on one request. */
function previewHeaders(url: string): Map<string, string> {
	let middleware: Middleware | undefined;
	const plugin = vercelHeadersPreview(VERCEL_JSON) as {
		configurePreviewServer: (server: PreviewServer) => void;
	};
	plugin.configurePreviewServer({
		middlewares: { use: (fn: Middleware) => (middleware = fn) },
	} as unknown as PreviewServer);
	const set = new Map<string, string>();
	let passed = false;
	middleware?.({ url }, { setHeader: (k, v) => set.set(k, v) }, () => {
		passed = true;
	});
	expect(passed).toBe(true);
	return set;
}

describe("vite preview serves the vercel.json headers", () => {
	it.each([
		"/",
		"/login",
		"/stats?range=7d",
		"/ad-frame.html",
		"/ad-frame.html/",
		"/create-lineitem",
		"/api/health",
		"/assets/index-DEcv36sg.js",
	])("%s: exactly the headers production sends", (url) => {
		const path = url.split("?")[0];
		expect(previewHeaders(url)).toEqual(headersForPath(RULES, path));
	});

	it("the ad frame and the app get different policies, as on Vercel", () => {
		expect(previewHeaders("/ad-frame.html").get(CSP)).toContain("sandbox");
		expect(previewHeaders("/").get(CSP)).not.toContain("'unsafe-inline'");
		expect(previewHeaders("/api/x").has(CSP)).toBe(false);
	});
});
