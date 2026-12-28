import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const TOUCH_TARGET_PX = 44;
/** One line of `text-sm`: what a mouse gets from `md`. */
const LINE_PX = 20;
const FOOTER_LINKS = 6;
const HEIGHT = 800;

async function linkHeights(page: Page): Promise<number[]> {
	await page.goto("/about");
	const links = page
		.getByRole("navigation", { name: "Footer" })
		.getByRole("link");
	await expect(links).toHaveCount(FOOTER_LINKS);
	return links.evaluateAll((els) =>
		els.map((el) => Math.round(el.getBoundingClientRect().height)),
	);
}

test.describe("footer links", () => {
	for (const width of [320, 375, 767]) {
		test(`at ${width} px: 44 px high, no sideways scroll`, async ({ page }) => {
			await page.setViewportSize({ width, height: HEIGHT });
			expect(Math.min(...(await linkHeights(page)))).toBeGreaterThanOrEqual(
				TOUCH_TARGET_PX,
			);
			const sideways = await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			);
			expect(sideways).toBeLessThanOrEqual(0);
		});
	}

	test("from 768 px with a mouse: one text line high", async ({ page }) => {
		await page.setViewportSize({ width: 768, height: HEIGHT });
		expect(Math.max(...(await linkHeights(page)))).toBe(LINE_PX);
	});

	test.describe("on a wide touch screen", () => {
		test.use({
			hasTouch: true,
			isMobile: true,
			viewport: { width: 1024, height: HEIGHT },
		});

		test("44 px high too", async ({ page }) => {
			expect(Math.min(...(await linkHeights(page)))).toBeGreaterThanOrEqual(
				TOUCH_TARGET_PX,
			);
		});
	});
});
