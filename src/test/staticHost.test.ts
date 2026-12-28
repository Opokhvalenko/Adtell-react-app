import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const SITE = "https://adtell-react-app.vercel.app";
const OG_IMAGE = resolve(ROOT, "public/images/og-image.png");
const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
// Previews fetch the image on every share; keep it light
const OG_MAX_BYTES = 300_000;
// PNG header: 8-byte signature, IHDR length + type, then width and height (big-endian)
const PNG_SIGNATURE = Buffer.from([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const PNG_WIDTH_OFFSET = 16;
const PNG_HEIGHT_OFFSET = 20;

const doc = new DOMParser().parseFromString(
	readFileSync(resolve(ROOT, "index.html"), "utf8"),
	"text/html",
);
const meta = (attr: "name" | "property", key: string) =>
	doc.head.querySelector(`meta[${attr}="${key}"]`)?.getAttribute("content");

describe("link preview tags (index.html)", () => {
	it("og:image is an absolute https URL to a file the build ships", () => {
		expect(meta("property", "og:image")).toBe(`${SITE}/images/og-image.png`);
		expect(existsSync(OG_IMAGE)).toBe(true);
		expect(meta("property", "og:image:alt")).toBeTruthy();
	});

	it("the image really is the size the tags declare, and stays small", () => {
		const png = readFileSync(OG_IMAGE);
		expect(png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)).toBe(
			true,
		);
		expect(png.readUInt32BE(PNG_WIDTH_OFFSET)).toBe(OG_WIDTH);
		expect(png.readUInt32BE(PNG_HEIGHT_OFFSET)).toBe(OG_HEIGHT);
		expect(meta("property", "og:image:width")).toBe(String(OG_WIDTH));
		expect(meta("property", "og:image:height")).toBe(String(OG_HEIGHT));
		expect(statSync(OG_IMAGE).size).toBeLessThan(OG_MAX_BYTES);
	});

	it("Twitter/X gets a large card with the same title and image", () => {
		expect(meta("name", "twitter:card")).toBe("summary_large_image");
		expect(meta("name", "twitter:title")).toBe(meta("property", "og:title"));
		expect(meta("name", "twitter:image")).toBe(meta("property", "og:image"));
		// X does not fall back to og:image:alt
		expect(meta("name", "twitter:image:alt")).toBe(
			meta("property", "og:image:alt"),
		);
		expect(meta("name", "twitter:description")).toBeTruthy();
	});

	it("the description claims only what the site does", () => {
		const description = meta("name", "description");
		// Two test partners are asked, not a list of adapters; the own ad server is the other source of ads
		expect(description).not.toContain("multi-adapter");
		expect(description).toContain("its own ad server");
	});

	it("og:title matches the page title; no site-wide canonical", () => {
		expect(meta("property", "og:title")).toBe(doc.title);
		// one static canonical would mark every SPA route a duplicate of "/"
		expect(doc.head.querySelector('link[rel="canonical"]')).toBeNull();
	});
});

describe("root files browsers and crawlers ask for (public/)", () => {
	it("favicon.ico exists at the root, same bytes as the linked icon", () => {
		const root = resolve(ROOT, "public/favicon.ico");
		expect(existsSync(root)).toBe(true);
		expect(
			readFileSync(root).equals(
				readFileSync(resolve(ROOT, "public/images/favicon.ico")),
			),
		).toBe(true);
	});

	it("robots.txt allows the site and keeps crawlers off the backend paths", () => {
		const robots = readFileSync(resolve(ROOT, "public/robots.txt"), "utf8");
		const lines = robots.split("\n").map((l) => l.trim());
		expect(lines).toContain("User-agent: *");
		expect(lines).toContain("Allow: /");
		expect(lines).toContain("Disallow: /api/");
		expect(lines).toContain("Disallow: /create-lineitem");
		expect(lines).toContain("Disallow: /public/");
	});
});

// Site files that may point at /images/*; tests do not count, they are not the site.
// Other public/ files (robots.txt, fonts, prebid) reference no images today; add one here if it does.
const IMAGE_REFERRERS = [
	"index.html",
	"public/site.webmanifest",
	"vercel.json",
];
const SRC_DIR = resolve(ROOT, "src");
const TEST_DIR = resolve(SRC_DIR, "test");
const TEST_FILE = /\.test\.tsx?$/;
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const siteSources = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return path === TEST_DIR ? [] : siteSources(path);
		return TEST_FILE.test(entry.name) ? [] : [path];
	});

describe("public/images holds only files the site uses", () => {
	it("every image is referenced by index.html, the manifest, vercel.json or src/", () => {
		const text = [
			...IMAGE_REFERRERS.map((file) => resolve(ROOT, file)),
			...siteSources(SRC_DIR),
		]
			.map((file) => readFileSync(file, "utf8"))
			.join("\n");
		// Files only (no folders, no .DS_Store); the name must end where the reference ends
		// (a sentence-ending "." is fine, "og-image.png.bak" is not)
		const unused = readdirSync(resolve(ROOT, "public/images"), {
			withFileTypes: true,
		})
			.filter((entry) => entry.isFile() && !entry.name.startsWith("."))
			.map((entry) => entry.name)
			.filter(
				(name) =>
					!new RegExp(`/images/${escapeRegExp(name)}(?![\\w-]|\\.\\w)`).test(
						text,
					),
			);
		expect(unused).toEqual([]);
	});
});
