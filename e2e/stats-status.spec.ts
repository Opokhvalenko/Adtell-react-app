import type { Page } from "@playwright/test";
import { statsAnswerFor } from "../src/test/statsAnswer";
import { expect, signIn, test } from "./fixtures";

const STATS = "GET /api/analytics/stats";
const HTTP_OK = 200;

const ROWS = Array.from({ length: 30 }, (_, i) => ({
	day: "2026-12-13",
	event: "noBid",
	adapter: `row-${i + 1}`,
	count: 1,
	wins: 0,
	cpmAvg: null,
}));

const spoken = (page: Page) =>
	page.getByRole("main").locator('[role="status"].sr-only');

for (const width of [640, 1280]) {
	test(`at ${width} px the keyboard keeps its place on the pager, and the new rows are named`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await signIn(page, api);
		api.set(STATS, (request) => ({
			status: HTTP_OK,
			body: statsAnswerFor(request.url(), ROWS),
		}));
		await page.goto("/stats");
		await expect(page.getByText("1–25 of 30", { exact: true })).toBeVisible();
		await expect(spoken(page)).toHaveText("");

		const next = page.getByRole("button", { name: "Next page" });
		const previous = page.getByRole("button", { name: "Previous page" });
		const last = page.getByText("26–30 of 30", { exact: true });
		await next.focus();
		await page.keyboard.press("Enter");
		await expect(last).toBeVisible();
		await expect(next).toBeFocused();
		await expect(spoken(page)).toHaveText("Rows 26–30 of 30.");
		await page.keyboard.press("Enter");
		await expect(last).toBeVisible();
		await expect(next).toBeFocused();
		// A pale button would make its focus ring pale too
		await expect(next).toHaveCSS("opacity", "1");

		await page.keyboard.press("Shift+Tab");
		await expect(previous).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(page.getByText("1–25 of 30", { exact: true })).toBeVisible();
		await expect(previous).toBeFocused();

		await page
			.getByRole("group", { name: "Group by" })
			.getByRole("button", { name: "Hour" })
			.click();
		await expect(spoken(page)).toHaveText("Statistics updated: 30 rows.");
		// Hidden from sight only: it takes no room and does not widen the page
		expect(
			await page.evaluate(
				() =>
					document.documentElement.scrollWidth -
					document.documentElement.clientWidth,
			),
		).toBe(0);
	});
}
