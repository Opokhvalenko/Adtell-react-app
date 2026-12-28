/**
 * Rules for the production build in `dist/`. Run by `scripts/check-build.ts`
 * (`npm run check:build`, CI step «Check build output») and unit-tested on fake builds.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Route pages loaded with `lazy()` in `src/routes/AppRoutes.tsx`: each must stay a separate file. */
export const LAZY_CHUNKS = [
	"AboutPage",
	"AdDemo",
	"AdvertisePage",
	"ArticlePage",
	"CreateAdShadow",
	"Feed",
	"LoginForm",
	"MyAdsPage",
	"PrivacyPage",
	"RegisterForm",
	"StatsPage",
] as const;

/** Lazy pages built only in development (`ADS_DEBUG` is false in production): never in `dist`. */
export const DEV_ONLY_CHUNKS = ["AdsDebugPage"] as const;

/** Only `react-dom/client` has it: the code that mounts the app. */
export const REACT_DOM_MARKER = "__reactContainer";

/** The global the error SDK keeps its state in: found only in the chunk with the SDK. */
export const SENTRY_MARKER = "__SENTRY__";

/**
 * `vite-plugin-compression` skips files below its default `threshold` (1025 bytes). It would also
 * skip a file whose compressed copy is not smaller (`skipIfLargerOrEqual`); minified JS and CSS
 * always shrink, so a missing copy above the threshold means the plugin did not run.
 */
export const COMPRESSION_THRESHOLD_BYTES = 1025;

/** Any `console.<method>(` call: Terser's `drop_console` removes them all. */
const CONSOLE_CALL = /\bconsole\.[A-Za-z]+\(/g;

/**
 * React Router ships an inline `<script>` as text (`dangerouslySetInnerHTML: { __html: '…console.log(…' }`):
 * a string in the bundle, not a call the minifier can drop. A match is that text only when it sits
 * inside a string literal that opens right after `__html:` and is still open, at most this far back.
 */
export const INLINE_HTML_WINDOW = 40;
const INLINE_HTML_KEY = "__html:";

/** Content hash of an output file name, as Vite/Rolldown write it: `<name>-<8 chars>.<ext>`. */
const HASH = "[A-Za-z0-9_-]{8}";

/** True when `index` is inside the string literal that starts right after the last `__html:` before it. */
function insideInlineHtml(code: string, index: number): boolean {
	const before = code.slice(Math.max(0, index - INLINE_HTML_WINDOW), index);
	const key = before.lastIndexOf(INLINE_HTML_KEY);
	if (key === -1) return false;
	const text = before.slice(key + INLINE_HTML_KEY.length);
	const quote = text[0];
	if (quote !== "'" && quote !== '"' && quote !== "`") return false;
	// Still open: no unescaped closing quote between the opening one and the match
	return !new RegExp(`(?<!\\\\)${quote}`).test(text.slice(1));
}

/** Counts console calls in minified code, skipping the inline HTML text above. */
export function consoleCalls(code: string): number {
	return [...code.matchAll(CONSOLE_CALL)].filter(
		(match) => !insideInlineHtml(code, match.index),
	).length;
}

type VercelConfig = {
	headers?: Array<{
		source: string;
		headers: Array<{ key: string; value: string }>;
	}>;
};

/** Every file under `dir`, as paths relative to it with `/` separators. */
function listFiles(dir: string): string[] {
	return fs
		.readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) =>
			path
				.relative(dir, path.join(entry.parentPath, entry.name))
				.split(path.sep)
				.join("/"),
		);
}

/** The `vercel.json` header sources that mark a path as cached for a year. */
function immutableSources(vercelJson: string): RegExp[] {
	const config = JSON.parse(
		fs.readFileSync(vercelJson, "utf8"),
	) as VercelConfig;
	return (
		(config.headers ?? [])
			.filter((rule) =>
				rule.headers.some(
					(h) =>
						h.key.toLowerCase() === "cache-control" &&
						h.value.includes("immutable"),
				),
			)
			// Vercel sources are path-to-regexp; with only unnamed groups they are plain regexps
			.map((rule) => new RegExp(`^${rule.source}$`))
	);
}

/**
 * The HTML files with inline scripts besides the app shell, each under its own permissive policy
 * in vercel.json: ad creatives run in the sandboxed ad frame (modules/prebid.auction.js,
 * AD_FRAME_SRC), and Google's tag in the Google ad page (src/features/ads/googleAd.ts).
 */
export const AD_FRAME_HTML = "ad-frame.html";
export const GOOGLE_AD_HTML = "google-ad.html";
const OWN_POLICY_HTML = [AD_FRAME_HTML, GOOGLE_AD_HTML];

const SCRIPT_TAG = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const SRC_ATTRIBUTE = /\ssrc\s*=/i;
const CSP_HASH = /'sha256-[A-Za-z0-9+/]+=*'/g;

/** The bodies of the inline `<script>` elements (those without `src`), byte for byte. */
export function inlineScripts(html: string): string[] {
	return [...html.matchAll(SCRIPT_TAG)]
		.filter((match) => !SRC_ATTRIBUTE.test(match[1]))
		.map((match) => match[2]);
}

/** The CSP source that allows one inline script: the hash of its exact UTF-8 bytes. */
export function cspHash(script: string): string {
	return `'sha256-${createHash("sha256").update(script, "utf8").digest("base64")}'`;
}

/** The CSP that `vercel.json` sends with the app shell (`/`). */
function appCsp(vercelJson: string): string | undefined {
	const config = JSON.parse(
		fs.readFileSync(vercelJson, "utf8"),
	) as VercelConfig;
	return (config.headers ?? [])
		.filter((rule) => new RegExp(`^${rule.source}$`).test("/"))
		.flatMap((rule) => rule.headers)
		.find((h) => h.key.toLowerCase() === "content-security-policy")?.value;
}

/** Inline scripts of the built HTML against the hashes in the app CSP, both ways. */
function checkInlineScripts(
	distDir: string,
	files: string[],
	vercelJson: string,
): string[] {
	const problems: string[] = [];
	const shell = path.join(distDir, "index.html");
	if (!fs.existsSync(shell)) return ["index.html is missing"];
	for (const html of OWN_POLICY_HTML)
		if (!files.includes(html)) problems.push(`${html} is missing`);

	// Raw file text, never normalised: the hash covers indentation and line endings
	const scripts = inlineScripts(fs.readFileSync(shell, "utf8"));
	const allowed: string[] = appCsp(vercelJson)?.match(CSP_HASH) ?? [];
	for (const script of scripts) {
		// The HTML parser turns CRLF into LF before the browser hashes the script, so a CR here
		// would pass this check and still be blocked (an autocrlf checkout, a Windows build)
		if (script.includes("\r")) {
			problems.push(
				"index.html has a carriage return in an inline script (CRLF line endings)",
			);
			continue;
		}
		const hash = cspHash(script);
		if (!allowed.includes(hash)) {
			problems.push(
				`index.html has an inline script without its hash ${hash} in the vercel.json CSP`,
			);
		}
	}
	const used = new Set(scripts.map(cspHash));
	for (const hash of allowed) {
		if (!used.has(hash)) {
			problems.push(
				`the vercel.json CSP allows ${hash}, which no script in index.html has`,
			);
		}
	}

	for (const html of files.filter((f) => f.endsWith(".html"))) {
		if (html === "index.html" || OWN_POLICY_HTML.includes(html)) continue;
		if (
			inlineScripts(fs.readFileSync(path.join(distDir, html), "utf8")).length >
			0
		) {
			problems.push(`${html} has an inline script the CSP blocks`);
		}
	}
	return problems;
}

/** The entry `<script type="module" src="/assets/…">` of the shell, as Vite writes it. */
const ENTRY_SCRIPT =
	/<script\b[^>]*\btype="module"[^>]*\bsrc="\/assets\/([^"]+\.js)"/;
const MODULE_PRELOAD =
	/<link\b[^>]*\brel="modulepreload"[^>]*\bhref="\/assets\/([^"]+\.js)"/g;
/** A static import in minified output: `from"./x.js"` or `import"./x.js"`, never `import("./x.js")`. */
const STATIC_IMPORT = /(?:from|import)\s*["']\.\/([^"']+\.js)["']/g;

/**
 * The error SDK must not be in what the browser downloads before the page shows: the entry chunk,
 * the chunks the shell preloads, and everything they import statically. `src/lib/sentry.ts` loads
 * it after the page. With `expectSdk` (a DSN is set) some chunk must still have it.
 */
function checkStartupChunks(
	distDir: string,
	scripts: string[],
	read: (name: string) => string,
	expectSdk: boolean,
): string[] {
	const html = fs.readFileSync(path.join(distDir, "index.html"), "utf8");
	const entry = html.match(ENTRY_SCRIPT)?.[1];
	if (!entry) {
		return [
			"index.html has no entry script in /assets: the startup chunks cannot be checked",
		];
	}
	const problems: string[] = [];
	const preloads = [...html.matchAll(MODULE_PRELOAD)].map((m) => m[1]);
	const pending = [entry, ...preloads].map((name) => ({
		name,
		from: "index.html",
	}));
	const seen = new Set<string>();
	for (let next = pending.shift(); next; next = pending.shift()) {
		const { name, from } = next;
		if (seen.has(name)) continue;
		seen.add(name);
		if (!scripts.includes(name)) {
			problems.push(
				`${from} loads ${name} at startup, which is not in the build`,
			);
			continue;
		}
		const code = read(name);
		if (code.includes(SENTRY_MARKER)) {
			problems.push(
				`${name} has the error SDK: it must load only after the page (src/lib/sentry.ts)`,
			);
		}
		for (const m of code.matchAll(STATIC_IMPORT)) {
			pending.push({ name: m[1], from: name });
		}
	}
	if (
		expectSdk &&
		!scripts.some((name) => read(name).includes(SENTRY_MARKER))
	) {
		problems.push(
			"no chunk has the error SDK, though VITE_SENTRY_DSN is set: errors would go unreported",
		);
	}
	return problems;
}

export type BuildCheck = {
	/** One line per broken rule; empty when the build is fine. */
	problems: string[];
	/** Files found under `dist`, so a run that saw nothing cannot pass unnoticed. */
	files: number;
};

export type BuildCheckOptions = {
	/** The build had a DSN (`VITE_SENTRY_DSN`), so the error SDK must be in it. */
	expectSdk?: boolean;
};

/** Checks `distDir` against the rules above. */
export function checkBuild(
	distDir: string,
	vercelJson: string,
	{ expectSdk = false }: BuildCheckOptions = {},
): BuildCheck {
	const assetsDir = path.join(distDir, "assets");
	if (!fs.existsSync(assetsDir)) {
		return {
			problems: [`${assetsDir} is missing: run the build first`],
			files: 0,
		};
	}

	const problems: string[] = [];
	const files = listFiles(distDir);
	const assets = fs
		.readdirSync(assetsDir)
		.filter((name) => /\.(?:js|css)$/.test(name));
	const scripts = assets.filter((name) => name.endsWith(".js"));
	const read = (name: string): string =>
		fs.readFileSync(path.join(assetsDir, name), "utf8");
	const chunk = (name: string): RegExp => new RegExp(`^${name}-${HASH}\\.js$`);

	for (const map of files.filter((file) => file.endsWith(".map"))) {
		problems.push(`source map on the host: ${map}`);
	}

	const vendor = scripts.filter((name) => chunk("vendor").test(name));
	if (vendor.length !== 1) {
		problems.push(
			`expected one vendor chunk, found ${vendor.length}: ${vendor.join(", ")}`,
		);
	} else {
		const code = read(vendor[0]);
		if (!code.includes(REACT_DOM_MARKER))
			problems.push(`${vendor[0]} has no React DOM`);
		// Static (`from"./index-…"`, `import"./index-…"`) and dynamic (`import("./index-…")`) imports
		if (/["']\.\/index-[^"']+["']/.test(code)) {
			problems.push(`${vendor[0]} imports the entry chunk (circular chunks)`);
		}
	}
	for (const name of scripts.filter((n) => !vendor.includes(n))) {
		if (read(name).includes(REACT_DOM_MARKER)) {
			problems.push(`${name} has React DOM: it belongs in the vendor chunk`);
		}
	}

	for (const page of LAZY_CHUNKS) {
		if (!scripts.some((name) => chunk(page).test(name))) {
			problems.push(`lazy chunk ${page} is missing`);
		}
	}
	for (const page of DEV_ONLY_CHUNKS) {
		for (const name of scripts.filter((n) => chunk(page).test(n))) {
			problems.push(`${name} is a development-only page`);
		}
	}

	for (const name of scripts) {
		if (consoleCalls(read(name)) > 0) problems.push(`${name} calls console`);
	}

	for (const name of assets) {
		const size = fs.statSync(path.join(assetsDir, name)).size;
		if (
			size >= COMPRESSION_THRESHOLD_BYTES &&
			!files.includes(`assets/${name}.br`)
		) {
			problems.push(`assets/${name} (${size} B) has no .br copy`);
		}
	}

	problems.push(...checkInlineScripts(distDir, files, vercelJson));
	if (files.includes("index.html")) {
		problems.push(...checkStartupChunks(distDir, scripts, read, expectSdk));
	}

	const cached = immutableSources(vercelJson);
	for (const name of assets) {
		if (!cached.some((source) => source.test(`/assets/${name}`))) {
			problems.push(
				`/assets/${name} is not matched by the immutable cache rule in vercel.json`,
			);
		}
	}

	return { problems, files: files.length };
}
