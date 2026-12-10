// @vitest-environment node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	COMPRESSION_THRESHOLD_BYTES,
	checkBuild,
	consoleCalls,
	DEV_ONLY_CHUNKS,
	INLINE_HTML_WINDOW,
	LAZY_CHUNKS,
	REACT_DOM_MARKER,
} from "../../scripts/buildChecks.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const VERCEL_JSON = path.join(ROOT, "vercel.json");
const CLI = path.join(ROOT, "scripts/check-build.ts");
const HASH = "Ab3_x-9Z";
const BIG = "x".repeat(COMPRESSION_THRESHOLD_BYTES);

let dist: string;

/** Writes a file under the fake `dist`, plus its `.br` copy unless told not to. */
function put(file: string, content: string, { br = true } = {}): void {
	const full = path.join(dist, file);
	fs.mkdirSync(path.dirname(full), { recursive: true });
	fs.writeFileSync(full, content);
	if (br) fs.writeFileSync(`${full}.br`, "compressed");
}

/** A build that passes every check. */
function goodBuild(): void {
	put(`assets/vendor-${HASH}.js`, `const k="${REACT_DOM_MARKER}$1";${BIG}`);
	put(`assets/index-${HASH}.js`, `import"./vendor-${HASH}.js";${BIG}`);
	put(`assets/index-${HASH}.css`, BIG);
	put(`assets/small-${HASH}.js`, "export{}", { br: false });
	for (const chunk of LAZY_CHUNKS) put(`assets/${chunk}-${HASH}.js`, BIG);
	// A copied third-party file outside assets may log
	put("prebid/prebid.js", 'console.log("pbjs")');
}

const problems = (vercelJson = VERCEL_JSON): string[] =>
	checkBuild(dist, vercelJson).problems;

beforeEach(() => {
	dist = fs.mkdtempSync(path.join(os.tmpdir(), "check-build-"));
	goodBuild();
});

afterEach(() => {
	fs.rmSync(dist, { recursive: true, force: true });
});

describe("checkBuild", () => {
	it("accepts a build that meets every rule and counts the files it saw", () => {
		expect(checkBuild(dist, VERCEL_JSON)).toEqual({
			problems: [],
			// 3 + small + lazy pages, each with a .br copy except small; prebid + its .br
			files: (3 + LAZY_CHUNKS.length) * 2 + 1 + 2,
		});
	});

	it("asks for a build when dist/assets is missing", () => {
		fs.rmSync(path.join(dist, "assets"), { recursive: true });
		expect(problems()).toEqual([
			expect.stringContaining("run the build first"),
		]);
	});

	it("rejects a source map anywhere in dist", () => {
		put("assets/index.js.map", "{}", { br: false });
		put("prebid/prebid.js.map", "{}", { br: false });
		expect(problems()).toEqual([
			"source map on the host: assets/index.js.map",
			"source map on the host: prebid/prebid.js.map",
		]);
	});

	it("rejects a build without a vendor chunk, or with two", () => {
		fs.rmSync(path.join(dist, `assets/vendor-${HASH}.js`));
		expect(problems()).toContain("expected one vendor chunk, found 0: ");

		goodBuild();
		put("assets/vendor-Zz9_x-9Z.js", BIG);
		expect(problems()[0]).toMatch(/^expected one vendor chunk, found 2/);
	});

	it("rejects React DOM outside the vendor chunk", () => {
		put(`assets/vendor-${HASH}.js`, BIG);
		put(`assets/index-${HASH}.js`, `const k="${REACT_DOM_MARKER}$1";${BIG}`);
		expect(problems()).toEqual([
			`vendor-${HASH}.js has no React DOM`,
			`index-${HASH}.js has React DOM: it belongs in the vendor chunk`,
		]);
	});

	it.each([
		`import{a}from"./index-${HASH}.js";`,
		`import"./index-${HASH}.js";`,
		`const m=()=>import("./index-${HASH}.js");`,
	])("rejects a vendor chunk that imports the entry chunk: %s", (line) => {
		put(`assets/vendor-${HASH}.js`, `${line}${REACT_DOM_MARKER}${BIG}`);
		expect(problems()).toEqual([
			`vendor-${HASH}.js imports the entry chunk (circular chunks)`,
		]);
	});

	it("rejects a missing lazy page chunk, even when a look-alike chunk exists", () => {
		fs.rmSync(path.join(dist, `assets/Feed-${HASH}.js`));
		put(`assets/Feed-Item-${HASH}.js`, BIG);
		expect(problems()).toEqual(["lazy chunk Feed is missing"]);
	});

	it("rejects a development-only page in the build", () => {
		put(`assets/${DEV_ONLY_CHUNKS[0]}-${HASH}.js`, BIG);
		expect(problems()).toEqual([
			`${DEV_ONLY_CHUNKS[0]}-${HASH}.js is a development-only page`,
		]);
	});

	it.each(["log", "warn", "error", "info", "debug", "table", "trace", "dir"])(
		"rejects a console.%s call in assets",
		(method) => {
			put(
				`assets/Feed-${HASH}.js`,
				`${BIG}\nfunction f(){console.${method}("x")}`,
			);
			expect(problems()).toEqual([`Feed-${HASH}.js calls console`]);
		},
	);

	it("skips console text inside React Router's inline HTML, not a call next to it", () => {
		const inlineHtml = `__html:'\\n        console.log(\\n  "💿 Hey developer"'`;
		expect(consoleCalls(`a({${inlineHtml}})`)).toBe(0);
		// The string is still open, but the call is past the window: counted
		const far = " ".repeat(INLINE_HTML_WINDOW);
		expect(consoleCalls(`__html:'${far}console.log(1)`)).toBe(1);
		expect(consoleCalls(`__html:'${far.slice(10)}console.log(1)`)).toBe(0);
		expect(consoleCalls("console.log(1);console.error(2)")).toBe(2);
	});

	it("counts a real call close after __html: when the HTML string is already closed or absent", () => {
		expect(consoleCalls("a({__html:b}),console.log(1)")).toBe(1);
		expect(consoleCalls("a({__html:''}),console.log(1)")).toBe(1);
		expect(consoleCalls('a({__html:"x"}),console.log(1)')).toBe(1);
		expect(consoleCalls("a({__html:`x`}),console.log(1)")).toBe(1);
		// An escaped quote does not close the string
		expect(consoleCalls("a({__html:'it\\'s console.log(1)'})")).toBe(0);
		expect(consoleCalls('a({__html:"<b>",x:"console.log(1)"})')).toBe(1);
	});

	it("allows the word console without a call", () => {
		put(
			`assets/Feed-${HASH}.js`,
			`${BIG};const k="console";globalThis.console;`,
		);
		expect(problems()).toEqual([]);
	});

	it.each([`AdDemo-${HASH}.js`, `index-${HASH}.css`])(
		"rejects %s at the compression threshold without a .br copy",
		(name) => {
			fs.rmSync(path.join(dist, `assets/${name}.br`));
			expect(problems()).toEqual([
				`assets/${name} (${COMPRESSION_THRESHOLD_BYTES} B) has no .br copy`,
			]);
		},
	);

	it.each(["runtime.js", "runtime-Ab3x9Z.js", "runtime-Ab3_x-9Zq.js"])(
		"rejects an asset name the immutable cache rule does not match: %s",
		(name) => {
			put(`assets/${name}`, "export{}", { br: false });
			expect(problems()).toEqual([
				`/assets/${name} is not matched by the immutable cache rule in vercel.json`,
			]);
		},
	);

	it("reports every asset when vercel.json has no immutable rule", () => {
		const bare = path.join(dist, "vercel.json");
		fs.writeFileSync(bare, JSON.stringify({ headers: [] }));
		const uncached = problems(bare).filter((p) =>
			p.includes("immutable cache rule"),
		);
		expect(uncached).toHaveLength(
			fs
				.readdirSync(path.join(dist, "assets"))
				.filter((n) => !n.endsWith(".br")).length,
		);
	});
});

describe("LAZY_CHUNKS", () => {
	it("lists exactly the lazy() pages of the routes, apart from development-only ones", () => {
		const routes = fs.readFileSync(
			path.join(ROOT, "src/routes/AppRoutes.tsx"),
			"utf8",
		);
		const pages = [
			...routes.matchAll(/lazy\(\(\) => import\("[^"]*\/([^/"]+)"\)\)/g),
		].map((m) => m[1]);
		expect(pages.length).toBeGreaterThan(0);
		// A renamed dev-only page would leave its build rule checking nothing
		expect(pages).toEqual(expect.arrayContaining([...DEV_ONLY_CHUNKS]));
		expect(
			pages
				.filter((p) => !(DEV_ONLY_CHUNKS as readonly string[]).includes(p))
				.sort(),
		).toEqual([...LAZY_CHUNKS].sort());
	});
});

describe("check-build CLI", () => {
	const run = (...args: string[]) =>
		spawnSync(
			process.execPath,
			[
				"--experimental-strip-types",
				"--disable-warning=ExperimentalWarning",
				CLI,
				...args,
			],
			{ encoding: "utf8" },
		);

	it("passes a good build and says how many files it checked", () => {
		const result = run(dist, VERCEL_JSON);
		expect(result.stderr).toBe("");
		expect(result.stdout).toMatch(/^✓ build output checked \(\d+ files\)\n$/);
		expect(result.status).toBe(0);
	});

	it("fails with exit 1 and one line per problem", () => {
		put("assets/index.js.map", "{}", { br: false });
		const result = run(dist, VERCEL_JSON);
		expect(result.stderr).toBe(
			"✗ source map on the host: assets/index.js.map\n",
		);
		expect(result.stdout).toBe("");
		expect(result.status).toBe(1);
	});

	it("fails when there is no build", () => {
		const result = run(path.join(dist, "nothing-here"), VERCEL_JSON);
		expect(result.stderr).toMatch(/run the build first/);
		expect(result.status).toBe(1);
	});
});
