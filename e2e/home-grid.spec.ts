import type { Locator, Page } from "@playwright/test";
import type { RawFeedResponse } from "../src/types/feed";
import { type ApiMock, expect, test } from "./fixtures";
import {
	numberedStories,
	PNG_1X1,
	STORY_IMAGE_ORIGIN,
	TOP_SLOT_ID,
} from "./mockData";

const HTTP_OK = 200;
const HEIGHT = 900;
const ROUNDING_PX = 1;
/** Fonts of Linux and Android are wider than the ones this may run with. */
const WIDER_FONT = "105%";

/** Hacker News allows 80 characters in a title. */
const LONGEST_TITLE =
	"Every new member of the committee has published campaign money and its sources 1";
const LONG_SITE = "international-journalism-observatory.example";
const TEXT_ID = "grid-long";

const FEED: RawFeedResponse = {
	title: "Hacker News",
	cursor: null,
	items: [
		{ ...numberedStories("grid", 1)[0], content: "<p>What it is about.</p>" },
		{
			id: TEXT_ID,
			title: LONGEST_TITLE,
			link: `https://${LONG_SITE}/story`,
			pubDate: "2026-12-08T09:00:00Z",
			content: `<p>${"A sentence of the summary. ".repeat(20)}</p>`,
			image: null,
		},
		...numberedStories("more", 8),
	],
};

function serve(api: ApiMock, feed: RawFeedResponse = FEED) {
	api.set("GET /api/feed", { status: HTTP_OK, body: feed });
	api.set(`GET /api/article/${TEXT_ID}`, {
		status: HTTP_OK,
		body: {
			url: `https://${LONG_SITE}/story`,
			title: LONGEST_TITLE,
			html: "<p>Body</p>",
		},
	});
}

async function boxOf(target: Locator) {
	await expect(target).toBeVisible();
	const box = await target.boundingBox();
	if (!box) throw new Error("no box");
	return box;
}

const sideways = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

/** How many lines the element shows, and whether it hides any of its text. */
const linesOf = (target: Locator) =>
	target.evaluate((el) => ({
		shown: Math.round(
			el.getBoundingClientRect().height /
				Number.parseFloat(getComputedStyle(el).lineHeight),
		),
		cut: el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth,
	}));

test.describe("the top banner starts where the content does", () => {
	// 762 and 1004: the narrowest screens of the 728 and the 970 px banner; 1600: the left ad
	for (const width of [640, 762, 778, 1004, 1024, 1280, 1440, 1600, 1700]) {
		for (const [name, path] of [
			["Home", "/"],
			["a story", `/news/${TEXT_ID}`],
		] as const) {
			test(`${name} at ${width} px`, async ({ page, api }) => {
				await page.setViewportSize({ width, height: HEIGHT });
				serve(api);
				await page.goto(path);
				const title = await boxOf(
					page.getByRole("main").getByRole("heading", { level: 1 }),
				);
				const banner = await boxOf(page.locator(`#${TOP_SLOT_ID}`));
				expect(Math.abs(banner.x - title.x)).toBeLessThanOrEqual(ROUNDING_PX);
				// Whole: the slot is as wide as its ad and the 1 px frame, inside the screen
				const size = width >= 1004 ? 970 : width >= 762 ? 728 : 320;
				expect(banner.width).toBe(size + 2);
				expect(banner.x + banner.width).toBeLessThanOrEqual(width);
				expect(await sideways(page)).toBeLessThanOrEqual(0);
			});
		}
	}
});

test("at 1440 px the feed fills the column beside the ad", async ({
	page,
	api,
}) => {
	await page.setViewportSize({ width: 1440, height: HEIGHT });
	serve(api);
	await page.goto("/");
	const lead = await boxOf(page.getByRole("main").locator("article").first());
	expect(Math.abs(lead.x - 104)).toBeLessThanOrEqual(ROUNDING_PX);
	expect(Math.abs(lead.x + lead.width - 996)).toBeLessThanOrEqual(ROUNDING_PX);
});

test.describe("a phone shows whole titles and site names", () => {
	for (const width of [320, 360, 375, 414]) {
		test(`at ${width} px, also with a wider font`, async ({ page, api }) => {
			await page.setViewportSize({ width, height: HEIGHT });
			serve(api);
			await page.goto("/");
			const row = page
				.getByRole("main")
				.locator("article", { hasText: LONGEST_TITLE });
			const title = row.getByRole("heading");
			const site = row.getByText(LONG_SITE, { exact: true });
			await expect(title).toBeVisible();
			for (const size of ["100%", WIDER_FONT]) {
				await page.evaluate((value) => {
					document.documentElement.style.fontSize = value;
				}, size);
				expect((await linesOf(title)).cut, `title, ${size}`).toBe(false);
				expect((await linesOf(site)).cut, `site, ${size}`).toBe(false);
				// The summary stays short
				const summary = row.getByText("A sentence of the summary.");
				expect(await linesOf(summary)).toEqual({ shown: 2, cut: true });
				expect(await sideways(page)).toBeLessThanOrEqual(0);
			}
		});
	}

	test("from 640 px the title is two lines at most and the site name one", async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width: 640, height: HEIGHT });
		serve(api);
		await page.goto("/");
		const row = page
			.getByRole("main")
			.locator("article", { hasText: LONGEST_TITLE });
		await expect(row.getByRole("heading")).toHaveCSS("-webkit-line-clamp", "2");
		await expect(row.getByText(LONG_SITE, { exact: true })).toHaveCSS(
			"white-space",
			"nowrap",
		);
	});
});

test("the top story is the first with a picture; after it the reader goes on from the top", async ({
	page,
	api,
}) => {
	const stories = numberedStories("top", 8).map((story, i) => ({
		...story,
		pubDate: `2026-12-08T10:0${8 - i}:00Z`,
		image: i === 4 ? `${STORY_IMAGE_ORIGIN}/top.png` : null,
	}));
	api.set(`GET ${STORY_IMAGE_ORIGIN}/top.png`, {
		status: HTTP_OK,
		contentType: "image/png",
		body: PNG_1X1,
	});
	api.set("GET /api/feed", {
		status: HTTP_OK,
		body: { title: "Hacker News", cursor: null, items: stories },
	});
	api.set("GET /api/article/top-4", {
		status: HTTP_OK,
		body: {
			url: stories[4].link,
			title: stories[4].title,
			html: "<p>Body</p>",
		},
	});
	const titles = page.getByRole("main").locator("article").getByRole("heading");
	await page.goto("/");
	await expect(titles).toHaveText(
		[4, 0, 1, 2, 3, 5, 6, 7].map((n) => `Story number ${n}`),
	);

	const link = page.getByRole("link", { name: "Read more: Story number 4" });
	await link.click();
	await expect(page.getByText("Body", { exact: true })).toBeVisible();
	const next = page.getByRole("region", { name: "Next stories" });
	await expect(next.getByRole("heading", { level: 3 })).toHaveText(
		[0, 1, 2].map((n) => `Story number ${n}`),
	);
	await page.getByRole("link", { name: "Back to feed" }).first().click();
	await expect(link).toBeFocused();
});
