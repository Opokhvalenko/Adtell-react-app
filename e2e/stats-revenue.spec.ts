import type { Page } from "@playwright/test";
import { isDayRequest, statsAnswer } from "../src/test/statsAnswer";
import { expect, signIn, test } from "./fixtures";

const STATS = "GET /api/analytics/stats";
const LIST = "GET /api/adserver/line-items";
const HTTP_OK = 200;
const PHONE_BELOW = 640;
const TABLET = 768;
/** With nowhere to break after the second word. */
const LONG_NAME = `Winter sale ${"W".repeat(100)}`;
const OWN = "65a1b2c3d4e5f60718293a01";
const DEAR = "65a1b2c3d4e5f60718293a02";

const ROWS = [
	{ creativeId: OWN, count: 900, wins: 1000, cpmAvg: 1 },
	{ creativeId: "house-1", count: 800, wins: 0, cpmAvg: null },
	{ creativeId: DEAR, count: 700, wins: 999_998, cpmAvg: 999.999 },
];

const ad = (id: string, name: string) => ({
	id,
	name,
	sizes: ["300x250"],
	active: true,
	createdAt: "2026-12-14T06:27:00.000Z",
	preview: { kind: "none" },
});

const frame = (page: Page) =>
	page.getByRole("region", { name: "Statistics table" });

for (const width of [320, 375, 640, 768, 1024, 1280, 1440]) {
	test(`at ${width} px own ads have names, the dearest comes first, nothing is cut`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await signIn(page, api);
		api.set(LIST, {
			status: HTTP_OK,
			body: { items: [ad(OWN, "Boots"), ad(DEAR, LONG_NAME)] },
		});
		api.set(STATS, (request) => ({
			status: HTTP_OK,
			body: isDayRequest(new URL(request.url())) ? [] : statsAnswer(ROWS),
		}));
		await page.goto("/stats?groupBy=creativeId");
		await expect(frame(page).getByText("Boots")).toBeVisible();
		await expect(frame(page).getByText(OWN)).toBeVisible();

		const tiles = page.getByRole("group", { name: "Metrics in the table" });
		await expect(tiles.getByText("999,998", { exact: true })).toBeVisible();
		await page.evaluate(() => document.fonts.ready);
		expect(
			await tiles.locator("span").evaluateAll((spans) =>
				spans
					.filter((el) => getComputedStyle(el).display !== "inline")
					.filter((el) => el.scrollWidth > el.clientWidth)
					.map((el) => el.textContent),
			),
		).toEqual([]);

		if (width < PHONE_BELOW) {
			await frame(page)
				.getByRole("combobox", { name: "Sort by" })
				.selectOption({ label: "Revenue, USD" });
			await expect(frame(page).getByRole("listitem").first()).toContainText(
				LONG_NAME,
			);
			const sideways = await frame(page).evaluate(
				(el) => el.scrollWidth - el.clientWidth,
			);
			expect(sideways).toBeLessThanOrEqual(0);
		} else {
			if (width >= TABLET)
				expect(
					await frame(page).evaluate((el) => el.scrollWidth - el.clientWidth),
				).toBeLessThanOrEqual(0);
			await frame(page).getByRole("button", { name: "Revenue, USD" }).click();
			await expect(
				frame(page).getByRole("row").nth(1).getByRole("cell").first(),
			).toContainText(LONG_NAME);
		}
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			),
		).toBeLessThanOrEqual(0);
	});
}
