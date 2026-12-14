/**
 * The `headers` rules of `vercel.json`, applied the way Vercel applies them, so `vite preview`
 * (and the e2e run on it) serves the same CSP as production. `vite dev` stays without them: the
 * React refresh preamble is an inline script.
 *
 * A pure module: `vite.config.ts` uses it in a preview middleware, and the unit test checks it
 * against `vercel.json` without loading Vite.
 */
import fs from "node:fs";
import type { PluginOption } from "vite";

export type HeaderRule = {
	source: string;
	headers: Array<{ key: string; value: string }>;
};

/**
 * Every header the matching rules set, in rule order (Vercel applies all matching rules). With
 * only unnamed groups a Vercel source is a plain regexp, matched case-sensitively against the
 * path without the query string.
 */
export function headersForPath(
	rules: readonly HeaderRule[],
	path: string,
): Map<string, string> {
	const out = new Map<string, string>();
	for (const rule of rules) {
		if (!new RegExp(`^${rule.source}$`).test(path)) continue;
		for (const { key, value } of rule.headers) out.set(key, value);
	}
	return out;
}

/** `vite preview` middleware: the headers of `vercel.json` for each request path. */
export function vercelHeadersPreview(vercelJson: string): PluginOption {
	const { headers = [] } = JSON.parse(fs.readFileSync(vercelJson, "utf8")) as {
		headers?: HeaderRule[];
	};
	return {
		name: "vercel-headers-preview",
		configurePreviewServer(server) {
			server.middlewares.use((req, res, next) => {
				const path = (req.url ?? "/").split("?")[0] ?? "/";
				// Unchanged, `upgrade-insecure-requests` included: Chrome never upgrades
				// http://localhost (checked with the e2e run, 14.12)
				for (const [key, value] of headersForPath(headers, path)) {
					res.setHeader(key, value);
				}
				next();
			});
		},
	};
}
