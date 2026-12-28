import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	LEAD_IMAGE_QUALITY,
	LEAD_IMAGE_WIDTHS,
	leadImageSources,
	optimizedUrl,
} from "./storyImageSources";

type ImagesConfig = {
	sizes: number[];
	qualities: number[];
	formats: string[];
	minimumCacheTTL: number;
	remotePatterns: { protocol: string; hostname: string }[];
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

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("vercel.json images", () => {
	it("allows exactly the widths and quality the app asks for", () => {
		expect(images.sizes).toEqual([...LEAD_IMAGE_WIDTHS]);
		expect(images.qualities).toEqual([LEAD_IMAGE_QUALITY]);
	});

	it("WebP only, a month in cache, https only", () => {
		expect(images.formats).toEqual(["image/webp"]);
		expect(images.minimumCacheTTL).toBe(MONTH_S);
		expect(images.remotePatterns.map((p) => p.protocol)).toEqual(["https"]);
	});

	it("states SVG off and a script-free CSP explicitly", () => {
		expect(images.dangerouslyAllowSVG).toBe(false);
		expect(images.contentSecurityPolicy).toBe(SVG_CSP);
	});
});

describe("optimizedUrl", () => {
	it.each([
		[
			"https://a.test/x.jpg?v=1&s=2",
			"https%3A%2F%2Fa.test%2Fx.jpg%3Fv%3D1%26s%3D2",
		],
		[
			"https://a.test/фото #1.png",
			"https%3A%2F%2Fa.test%2F%D1%84%D0%BE%D1%82%D0%BE%20%231.png",
		],
	])("encodes the whole source url %s", (url, encoded) => {
		expect(optimizedUrl(url, 828)).toBe(
			`/_vercel/image?url=${encoded}&w=828&q=75`,
		);
	});
});

describe("leadImageSources", () => {
	const URL_1 = "https://img.test/1.jpg";

	it("off (dev, preview, e2e, CI): null, so the source picture is shown", () => {
		vi.stubEnv("VITE_IMAGE_OPTIMIZER", "");
		expect(leadImageSources(URL_1)).toBeNull();
	});

	it("on: the smaller width as src, both widths in srcSet, sizes of the lead box", () => {
		vi.stubEnv("VITE_IMAGE_OPTIMIZER", "vercel");
		expect(leadImageSources(URL_1)).toEqual({
			src: optimizedUrl(URL_1, 828),
			srcSet: `${optimizedUrl(URL_1, 828)} 828w, ${optimizedUrl(URL_1, 1536)} 1536w`,
			sizes:
				"(min-width: 64rem) 347px, (min-width: 51rem) 718px, (min-width: 40rem) calc(100vw - 98px), calc(100vw - 74px)",
		});
	});
});
