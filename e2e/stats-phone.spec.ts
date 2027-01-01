import type { Locator, Page } from "@playwright/test";
import { isDayRequest, statsAnswerFor } from "../src/test/statsAnswer";
import type { ApiMock } from "./fixtures";
import { expect, STATS_BY_DAY, signIn, test } from "./fixtures";

const STATS = "GET /api/analytics/stats";
const HTTP_OK = 200;
const DAY_MS = 86_400_000;
const PHONE = { width: 375, height: 740 };
const LAPTOP = { width: 1440, height: 900 };
/** The goal of the plan for ten rows at 375 px. */
const LONGEST_PAGE = 3000;

const dayAgo = (ago: number) =>
	new Date(Date.now() - ago * DAY_MS).toISOString().slice(0, 10);

/** As on the live site: eleven events a day. */
const EVENTS = [
	["aliasLoaded", "", 43, 0, 0],
	["auctionEnd", "prebid", 356, 0, 0],
	["auctionInit", "prebid", 357, 0, 0],
	["bidRequested", "prebid", 597, 0, 0],
	["bidResponse", "prebid", 1624, 1624, 0],
	["bidTimeout", "prebid", 3, 0, 0],
	["bidWon", "adtell", 1762, 1762, 1762],
	["bidWon", "prebid", 17, 0, 17],
	["bidderDone", "prebid", 96, 0, 0],
	["noBid", "prebid", 3, 0, 0],
	["pageView", "", 500, 0, 0],
] as const;
const ROWS = [0, 1, 2].flatMap((ago) =>
	EVENTS.map(([event, adapter, count, bids, wins]) => ({
		day: dayAgo(ago),
		event,
		adapter,
		count,
		bids,
		wins,
		cpmAvg: wins > 0 ? 1.17 : null,
	})),
);

const frame = (page: Page) =>
	page.getByRole("region", { name: "Statistics table" });
const list = (page: Page) => frame(page).getByRole("list", { name: "Rows" });
const rows = (page: Page) => list(page).getByRole("listitem");
const next = (page: Page) => page.getByRole("button", { name: "Next page" });

async function open(page: Page, api: ApiMock): Promise<void> {
	await signIn(page, api);
	for (const key of [STATS, STATS_BY_DAY])
		api.set(key, (request) => ({
			status: HTTP_OK,
			body: isDayRequest(new URL(request.url()))
				? ROWS
				: statsAnswerFor(request.url(), ROWS),
		}));
	await page.goto("/stats");
	await expect(page.getByText(/^1–\d+ of 33$/)).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

/** The top of the row is under the page header, not behind it, and above the middle of the screen. */
async function expectUnderHeader(page: Page, row: Locator): Promise<void> {
	const header = await page.getByRole("banner").boundingBox();
	const box = await row.boundingBox();
	const screen = page.viewportSize();
	if (!header || !box || !screen) throw new Error("not on screen");
	expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
	expect(box.y).toBeLessThan(screen.height / 2);
}

// Buttons and fields are higher for a finger
for (const hasTouch of [false, true])
	test.describe(hasTouch ? "touch" : "mouse", () => {
		test.use({ hasTouch, isMobile: hasTouch });
		test("at 375 px ten rows of two lines: the page is at most 3,000 px high", async ({
			page,
			api,
		}) => {
			await page.setViewportSize(PHONE);
			await open(page, api);
			await expect(rows(page)).toHaveCount(10);
			// Two lines: every part of a row starts at one of two heights. Large numbers in
			// several places may need a third, and the fonts of Linux are wider
			const lines = await rows(page).evaluateAll((items) =>
				items.map(
					(item) =>
						new Set(
							Array.from(item.querySelectorAll("dd"), (dd) =>
								Math.round(dd.getBoundingClientRect().top),
							),
						).size,
				),
			);
			expect(Math.max(...lines)).toBeLessThanOrEqual(3);
			expect(lines.filter((count) => count > 2).length).toBeLessThanOrEqual(3);
			expect(
				await page.evaluate(() => document.documentElement.scrollHeight),
			).toBeLessThanOrEqual(LONGEST_PAGE);
		});
	});

for (const width of [320, 375, 430]) {
	test(`at ${width} px Next and Previous show the first row and give the list the focus`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width, height: 740 });
		await open(page, api);
		await next(page).click();
		await expect(page.getByText("11–20 of 33", { exact: true })).toBeVisible();
		await expect(list(page)).toBeFocused();
		await expectUnderHeader(page, rows(page).first());
		await expect(
			page.getByRole("main").locator('[role="status"].sr-only'),
		).toHaveText("Rows 11–20 of 33.");
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			),
		).toBeLessThanOrEqual(0);
		await page.keyboard.press("Tab");
		await expect(page.getByRole("combobox", { name: "Rows" })).toBeFocused();
		await page.getByRole("button", { name: "Previous page" }).press("Enter");
		await expect(page.getByText("1–10 of 33", { exact: true })).toBeVisible();
		await expect(list(page)).toBeFocused();
		await expectUnderHeader(page, rows(page).first());
	});
}

test("on a computer Next leaves the page where it was", async ({
	page,
	api,
}) => {
	await page.setViewportSize(LAPTOP);
	await open(page, api);
	await next(page).scrollIntoViewIfNeeded();
	const before = await page.evaluate(() => window.scrollY);
	await next(page).click();
	await expect(page.getByText("26–33 of 33", { exact: true })).toBeVisible();
	await expect(next(page)).toBeFocused();
	// The shorter page may end higher, but it must not jump to its top
	expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before / 2);
});
