import type { Page } from "@playwright/test";
import { type ApiMock, expect, test } from "./fixtures";
import {
	AD_WAIT_MS,
	INLINE_SLOT_ID,
	numberedStories,
	ownAdAtAskedSize,
	TOP_SLOT_ID,
} from "./mockData";

/**
 * Below 1280 px Home has two ads, the top banner and one in the feed. A feed too short to have
 * the ad inside it shows it after the stories.
 */
const WIDTHS = [320, 375, 1279] as const;
const HEIGHT = 812;
/** From this width the ads stand beside the page instead. */
const SIDEBARS_WIDTH = 1280;
const SHORT = 3;
/** With this many the ad stands inside the feed (`IN_FEED_AD_AFTER` in Feed). */
const LONG = 6;

function serveFeed(api: ApiMock, count: number): void {
	api.set("GET /api/bid", ownAdAtAskedSize);
	api.set("GET /api/feed", {
		status: 200,
		body: {
			title: "Hacker News",
			cursor: null,
			items: numberedStories("short", count),
		},
	});
}

const inFeedAd = (page: Page) => page.locator(`#${INLINE_SLOT_ID}`);

/** Scrolls to the ad in the feed and waits for its creative. */
async function expectAdShown(page: Page): Promise<void> {
	await inFeedAd(page).scrollIntoViewIfNeeded();
	await expect(inFeedAd(page).locator("iframe")).toBeVisible({
		timeout: AD_WAIT_MS,
	});
}

for (const width of WIDTHS) {
	test.describe(`Home with a short feed at ${width} px`, () => {
		test.use({ viewport: { width, height: HEIGHT } });

		for (const count of [0, 1, LONG - 1]) {
			test(`${count} stories: the top ad and one whole ad after them`, async ({
				page,
				api,
			}) => {
				serveFeed(api, count);
				await page.goto("/");
				await expectAdShown(page);
				await expect(page.locator(`#${TOP_SLOT_ID} iframe`)).toBeAttached();

				const ad = await inFeedAd(page).locator("iframe").boundingBox();
				const last = await page
					.getByRole("main")
					.locator(count ? "article" : "button")
					.last()
					.boundingBox();
				if (!ad || !last) throw new Error("no box");
				expect(ad.y).toBeGreaterThan(last.y + last.height);
				expect(ad.x).toBeGreaterThanOrEqual(0);
				expect(ad.x + ad.width).toBeLessThanOrEqual(width);
				expect(
					await page.evaluate(
						() => document.documentElement.scrollWidth - window.innerWidth,
					),
				).toBe(0);
			});
		}

		for (const { count, what } of [
			{ count: SHORT, what: "keeps its ad" },
			{ count: LONG, what: "moves into the feed and is filled again" },
		]) {
			test(`Refresh from no stories to ${count}: the slot ${what}`, async ({
				page,
				api,
			}) => {
				serveFeed(api, 0);
				await page.goto("/");
				await expectAdShown(page);
				const before = await inFeedAd(page).elementHandle();

				serveFeed(api, count);
				await page
					.getByRole("button", { name: "Refresh", exact: true })
					.click();
				await expect(page.getByRole("main").getByRole("article")).toHaveCount(
					count,
				);

				await expect(inFeedAd(page)).toHaveCount(1);
				expect(
					await inFeedAd(page).evaluate((el, old) => el === old, before),
				).toBe(count === SHORT);
				await expectAdShown(page);
			});
		}
	});
}

test("from 1280 px a short feed has no ad of its own", async ({
	page,
	api,
}) => {
	await page.setViewportSize({ width: SIDEBARS_WIDTH, height: HEIGHT });
	serveFeed(api, SHORT);
	await page.goto("/");
	await expect(page.getByRole("main").getByRole("article")).toHaveCount(SHORT);
	await expect(inFeedAd(page)).toHaveCount(0);
});
