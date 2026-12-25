import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Keeps the README and docs/ads honest: English only, and every script, env variable, link and
 * badge they mention exists. Docs drift silently; this test makes the drift a red build.
 */

const ROOT = resolve(__dirname, "../..");
const ADS_DOCS = "docs/ads";
const DOCS = [
	"README.md",
	...readdirSync(resolve(ROOT, ADS_DOCS))
		.filter((name) => name.endsWith(".md"))
		.map((name) => `${ADS_DOCS}/${name}`),
];

const CYRILLIC = /[\u0400-\u04FF]/;
const NPM_RUN = /npm run ([\w:.-]*\w)/g;
const VITE_VAR = /\bVITE_[A-Z0-9_]*[A-Z0-9]/g;
const MD_LINK = /!?\[[^\]]*\]\(([^)\s]+)\)/g;
const HTML_SRC = /<img[^>]*\ssrc=["']([^"']+)["']/g;
const BADGE = /actions\/workflows\/([\w.-]+)\/badge\.svg\?branch=main/g;
const EXTERNAL = /^(https?:|mailto:)/;
/**
 * A fenced block: ``` or ~~~ (three or more), indented or not. It closes on a line
 * of the same character, as many or more, and nothing else, so "```js" inside a block does not close it;
 * a block never closed runs to the end of the file, as GitHub renders it.
 */
const FENCE =
	/^[ \t]*(([`~])\2{2,})[\s\S]*?(?:^[ \t]*\1\2*[ \t]*$|(?![\s\S]))/gm;
/** An ATX heading; a closing run of # counts only after a space, so "C#" keeps its #. */
const HEADING = /^#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/gm;
/** How much of an offending line the failure message shows. */
const PREVIEW_CHARS = 60;
/** A line that names variables the app no longer reads ("… are gone"). */
const GONE_WORD = /\bare gone\b/i;

const read = (path: string): string =>
	readFileSync(resolve(ROOT, path), "utf8");

/** Text outside fenced code blocks: links and headings there are not rendered. */
const prose = (text: string): string => text.replace(FENCE, "");

/** GitHub's heading anchor: lowercase, punctuation dropped, each space a hyphen. */
function githubSlug(heading: string): string {
	return heading
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
		.replace(/ /g, "-");
}

/** Anchors of every heading, with GitHub's -1, -2 suffix for repeats. */
function anchorsOf(text: string): Set<string> {
	const anchors = new Set<string>();
	const seen = new Map<string, number>();
	for (const match of prose(text).matchAll(HEADING)) {
		const slug = githubSlug(match[1]);
		const count = seen.get(slug) ?? 0;
		seen.set(slug, count + 1);
		anchors.add(count === 0 ? slug : `${slug}-${count}`);
	}
	return anchors;
}

function linksOf(text: string): string[] {
	const body = prose(text);
	return [...body.matchAll(MD_LINK), ...body.matchAll(HTML_SRC)]
		.map((match) => match[1])
		.filter((target) => !EXTERNAL.test(target));
}

describe("prose", () => {
	it("drops ``` and ~~~ fences, indented ones, longer closers, and is not closed by ```js or a mixed run", () => {
		const text = [
			"keep 1",
			"```sh",
			"npm run nope",
			"```",
			"keep 2",
			"  ~~~",
			"  [x](gone.md)",
			"  ~~~",
			"keep 3",
			"````md",
			"```",
			"inner",
			"````",
			"keep 4",
			"```",
			"longer closer",
			"````",
			"keep 5",
			"```",
			"```js",
			"```~~",
			"hidden",
			"```",
			"keep 6",
		].join("\n");
		const kept = prose(text);
		expect(kept.match(/keep \d/g)).toEqual([
			"keep 1",
			"keep 2",
			"keep 3",
			"keep 4",
			"keep 5",
			"keep 6",
		]);
		expect(kept).not.toMatch(/nope|gone\.md|inner|longer closer|hidden|`/);
	});

	it("drops a block that is never closed up to the end, also when a shorter run follows", () => {
		expect(prose("keep\n```\nnever closed")).toBe("keep\n");
		expect(prose("keep\n````\nx\n```\nstill code")).toBe("keep\n");
	});
});

describe("anchorsOf", () => {
	it("numbers repeats, drops a closing # run, skips an empty # line and headings in code", () => {
		const anchors = anchorsOf(
			[
				"##",
				"Not a heading",
				"## Setup",
				"## Setup",
				"## C#",
				"## Closed ##",
				"```",
				"## In code",
				"```",
			].join("\n"),
		);
		expect([...anchors]).toEqual(["setup", "setup-1", "c", "closed"]);
	});
});

describe("githubSlug", () => {
	it("drops punctuation such as « … » : and keeps the double hyphen GitHub makes", () => {
		expect(
			githubSlug("Note: the «sandboxed … cookie» console error is expected"),
		).toBe("note-the-sandboxed--cookie-console-error-is-expected");
	});

	it("drops backticks and keeps link text", () => {
		expect(githubSlug("Creative frame (`/ad-frame.html`) and CSP")).toBe(
			"creative-frame-ad-framehtml-and-csp",
		);
		expect(githubSlug("See [the doc](x.md) here")).toBe("see-the-doc-here");
	});
});

describe.each(DOCS)("%s", (path) => {
	const text = read(path);

	it("is English only", () => {
		const lines = text
			.split("\n")
			.map((line, index) => ({ line, at: index + 1 }))
			.filter(({ line }) => CYRILLIC.test(line))
			.map(({ line, at }) => `${path}:${at} ${line.slice(0, PREVIEW_CHARS)}`);
		expect(lines).toEqual([]);
	});

	it("names only npm scripts that exist", () => {
		const scripts = Object.keys(
			(JSON.parse(read("package.json")) as { scripts: Record<string, string> })
				.scripts,
		);
		const missing = [...text.matchAll(NPM_RUN)]
			.map((match) => match[1])
			.filter((name) => !scripts.includes(name));
		expect(missing).toEqual([]);
	});

	it("names only VITE_ variables that .env.example lists", () => {
		const known = new Set(read(".env.example").match(VITE_VAR) ?? []);
		const missing = text
			.split("\n")
			.filter((line) => !GONE_WORD.test(line))
			.flatMap((line) => line.match(VITE_VAR) ?? [])
			.filter((name) => !known.has(name));
		expect([...new Set(missing)]).toEqual([]);
	});

	it("links only to files and headings that exist", () => {
		const broken = linksOf(text).filter((target) => {
			const [file, anchor] = target.split("#");
			const targetPath = file
				? resolve(ROOT, dirname(path), file)
				: resolve(ROOT, path);
			if (!existsSync(targetPath)) return true;
			if (!anchor || !targetPath.endsWith(".md")) return false;
			return !anchorsOf(readFileSync(targetPath, "utf8")).has(anchor);
		});
		expect(broken).toEqual([]);
	});
});

describe.each([".biomeignore", ".gitignore"])("%s", (path) => {
	it("has English comments only", () => {
		expect(read(path)).not.toMatch(CYRILLIC);
	});
});

describe("README CI badge", () => {
	it("shows the main-branch badge of a workflow that exists", () => {
		const workflows = [...read("README.md").matchAll(BADGE)].map(
			(match) => match[1],
		);
		expect(workflows.length).toBeGreaterThan(0);
		for (const file of workflows) {
			expect(existsSync(resolve(ROOT, ".github/workflows", file)), file).toBe(
				true,
			);
		}
	});
});
