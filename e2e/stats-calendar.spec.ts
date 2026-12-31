import type { Page } from "@playwright/test";
import { statsAnswer } from "../src/test/statsAnswer";
import type { ApiMock } from "./fixtures";
import { expect, signIn, test } from "./fixtures";

/** August 2026 takes six weeks of the grid: the tallest calendar. */
const TALLEST = "2026-08-20T12:00:00Z";
const SIZES = [
	{ width: 320, height: 640 },
	{ width: 375, height: 740 },
	{ width: 375, height: 812 },
	{ width: 768, height: 1024 },
	{ width: 1440, height: 900 },
];
const LOW = { width: 667, height: 375 };

const dates = (page: Page) =>
	page.getByRole("button", { name: /^Dates \(UTC\)/ });
const calendar = (page: Page) =>
	page.getByRole("dialog", { name: "Choose date range" });
const button = (page: Page, name: string | RegExp) =>
	calendar(page).getByRole("button", { name });

async function openCalendar(
	page: Page,
	api: ApiMock,
	now: string,
	path = "/stats",
): Promise<void> {
	await page.clock.setFixedTime(new Date(now));
	await signIn(page, api);
	api.set("GET /api/analytics/stats", { status: 200, body: statsAnswer([]) });
	await page.goto(path);
	await expect(page.getByText(/^No data/).first()).toBeVisible();
	await dates(page).press("Enter");
	await expect(calendar(page)).toBeVisible();
}

/** Below the sticky header and above the lower edge of the screen. */
async function expectWholeOnScreen(page: Page): Promise<void> {
	const header = await page.getByRole("banner").boundingBox();
	const box = await calendar(page).boundingBox();
	if (!header || !box) throw new Error("no box");
	expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
	expect(box.y + box.height).toBeLessThanOrEqual(
		page.viewportSize()?.height ?? 0,
	);
}

for (const touch of [false, true])
	test.describe(`Stats calendar, ${touch ? "touch" : "mouse"}`, () => {
		test.use({ hasTouch: touch, isMobile: touch });

		for (const size of SIZES)
			test(`at ${size.width} × ${size.height} it opens whole, «Apply» included`, async ({
				page,
				api,
			}) => {
				await page.setViewportSize(size);
				await openCalendar(page, api, TALLEST);
				await expectWholeOnScreen(page);
				await expect(button(page, "Apply")).toBeInViewport({ ratio: 1 });
				// Nothing is hidden inside it either
				expect(
					await calendar(page).evaluate(
						(el) => el.scrollHeight - el.clientHeight,
					),
				).toBeLessThanOrEqual(0);
			});

		test("on a low screen it scrolls inside itself down to «Apply»", async ({
			page,
			api,
		}) => {
			await page.setViewportSize(LOW);
			await openCalendar(page, api, TALLEST);
			await expectWholeOnScreen(page);
			const pageAt = await page.evaluate(() => window.scrollY);
			await calendar(page).hover();
			// As a reader does: a script would also scroll a box that hides its overflow
			await page.mouse.wheel(0, 200);
			await expect(button(page, "Apply")).toBeInViewport({ ratio: 1 });
			expect(await page.evaluate(() => window.scrollY)).toBe(pageAt);

			await page.keyboard.press("Escape");
			await expect(dates(page)).toBeFocused();
			const header = await page.getByRole("banner").boundingBox();
			const field = await dates(page).boundingBox();
			expect(field?.y).toBeGreaterThanOrEqual(header?.height ?? LOW.height);
		});
	});

test("an open calendar that already fits does not move the page", async ({
	page,
	api,
}) => {
	const height = 1100;
	await page.setViewportSize({ width: 1440, height });
	await openCalendar(page, api, TALLEST);
	await expectWholeOnScreen(page);
	const pageHeight = await page.evaluate(
		() => document.documentElement.scrollHeight,
	);
	expect(pageHeight).toBeGreaterThan(height);
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("with the keyboard only the kept days are reached, over two months", async ({
	page,
	api,
}) => {
	await openCalendar(page, api, "2026-12-07T12:00:00Z");
	const next = button(page, "Next month");
	const previous = button(page, "Previous month");
	await previous.press("Enter");
	await expect(calendar(page)).toContainText("November 2026");
	await expect(previous).toBeFocused();
	await previous.press("Enter");
	await expect(calendar(page)).toContainText("November 2026");
	await expect(previous).toBeFocused();

	await page.keyboard.press("Tab");
	await expect(next).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(button(page, /30 November 2026$/)).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(button(page, "Today")).toBeFocused();
	await button(page, /30 November 2026$/).press("Enter");
	await next.press("Enter");
	await expect(button(page, / 8 December 2026$/)).toBeDisabled();
	await button(page, / 7 December 2026$/).press("Enter");
	await button(page, "Apply").press("Enter");
	await expect(page).toHaveURL(/\?from=2026-11-30&to=2026-12-07(&|$)/);
	await expect(dates(page)).toBeFocused();
});

test("a link with deleted dates opens the calendar on this month with nothing chosen", async ({
	page,
	api,
}) => {
	await page.clock.setFixedTime(new Date(TALLEST));
	await signIn(page, api);
	api.set("GET /api/analytics/stats", { status: 200, body: statsAnswer([]) });
	await page.goto("/stats?from=2026-05-01&to=2026-05-31");
	await expect(
		page.getByText(/^The events of these dates are already deleted/).first(),
	).toBeVisible();
	await dates(page).click();
	await expect(calendar(page)).toContainText("August 2026");
	await expect(calendar(page).locator('[aria-pressed="true"]')).toHaveCount(0);
	await expect(button(page, "Apply")).toBeDisabled();
});
