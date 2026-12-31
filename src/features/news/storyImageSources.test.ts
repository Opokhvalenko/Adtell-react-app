import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	resizedImageUrl,
	STORY_IMAGE_QUALITY,
	STORY_IMAGE_WIDTH,
} from "./storyImageSources";

type RemotePattern = {
	protocol: string;
	hostname: string;
	port: string;
	pathname: string;
	search: string;
};

type ImagesConfig = {
	sizes: number[];
	qualities: number[];
	formats: string[];
	minimumCacheTTL: number;
	remotePatterns: RemotePattern[];
	localPatterns: unknown[];
	dangerouslyAllowSVG?: boolean;
	contentSecurityPolicy?: string;
};

const images = (
	JSON.parse(readFileSync(resolve(process.cwd(), "vercel.json"), "utf8")) as {
		images: ImagesConfig;
	}
).images;

const MONTH_S = 2678400;
// Vercel blocks scripts in a passed-through SVG today, but does not document it; these two
// keys pin that down so a platform change cannot turn it off.
const SVG_CSP = "script-src 'none'; frame-src 'none'; sandbox;";

const ID = "6b3680a7d3c6e79bff307cc4";
const PICTURE = `https://adtell-api.onrender.com/api/feed-images/${ID}`;

/** Vercel's rule: `hostname` and `pathname` are regular expressions, the rest must be equal. */
function isAllowed(address: string): boolean {
	const url = new URL(address);
	return images.remotePatterns.some(
		(p) =>
			url.protocol === `${p.protocol}:` &&
			new RegExp(p.hostname).test(url.hostname) &&
			url.port === p.port &&
			new RegExp(p.pathname).test(url.pathname) &&
			url.search === p.search,
	);
}

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("vercel.json images", () => {
	it("allows exactly the widths and quality the app asks for", () => {
		expect(images.sizes).toEqual([
			STORY_IMAGE_WIDTH.row,
			STORY_IMAGE_WIDTH.lead,
		]);
		expect(images.qualities).toEqual([STORY_IMAGE_QUALITY]);
	});

	it("WebP only, a month in cache", () => {
		expect(images.formats).toEqual(["image/webp"]);
		expect(images.minimumCacheTTL).toBe(MONTH_S);
	});

	it("states SVG off and a script-free CSP explicitly", () => {
		expect(images.dangerouslyAllowSVG).toBe(false);
		expect(images.contentSecurityPolicy).toBe(SVG_CSP);
	});

	it("resizes the picture the app asks for", () => {
		vi.stubEnv("VITE_IMAGE_OPTIMIZER", "vercel");
		const asked = resizedImageUrl(ID, "row") ?? "";
		const source = new URL(asked, "https://site.test").searchParams.get("url");
		expect(source).toBe(PICTURE);
		expect(isAllowed(PICTURE)).toBe(true);
	});

	// Each other form would be one more picture out of the monthly limit
	it.each([
		["another site", "https://example.com/a.png"],
		["http", PICTURE.replace("https:", "http:")],
		["another port", PICTURE.replace(".com/", ".com:8443/")],
		["a longer host", PICTURE.replace(".com/", ".com.example.com/")],
		["a host before it", PICTURE.replace("adtell-api", "x.adtell-api")],
		[
			"any character for a dot",
			PICTURE.replace("api.onrender", "api-onrender"),
		],
		["a query", `${PICTURE}?1`],
		["capital letters", PICTURE.replace(ID, ID.toUpperCase())],
		["a slash at the end", `${PICTURE}/`],
		["a shorter id", PICTURE.slice(0, -1)],
		["a longer id", `${PICTURE}0`],
		["a path before it", PICTURE.replace("/api/", "/x/api/")],
		["another route", "https://adtell-api.onrender.com/api/feed"],
	])("refuses %s", (_, address) => {
		expect(isAllowed(address)).toBe(false);
	});

	it("resizes nothing of this site: that would lead around the rule through /api", () => {
		expect(images.localPatterns).toEqual([]);
	});
});

describe("resizedImageUrl", () => {
	it("off (dev, preview, e2e, CI): null, so the source picture is shown", () => {
		vi.stubEnv("VITE_IMAGE_OPTIMIZER", "");
		expect(resizedImageUrl(ID, "row")).toBeNull();
		expect(resizedImageUrl(ID, "lead")).toBeNull();
	});

	it.each([
		["row", 256],
		["lead", 828],
	] as const)("on: the %s picture is %i px wide", (variant, width) => {
		vi.stubEnv("VITE_IMAGE_OPTIMIZER", "vercel");
		expect(resizedImageUrl(ID, variant)).toBe(
			`/_vercel/image?url=https%3A%2F%2Fadtell-api.onrender.com%2Fapi%2Ffeed-images%2F${ID}&w=${width}&q=75`,
		);
	});
});
