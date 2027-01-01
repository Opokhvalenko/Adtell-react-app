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

/** How many links stand on each line, from the top. */
async function linksPerLine(page: Page): Promise<number[]> {
	await linkHeights(page);
	return page
		.getByRole("navigation", { name: "Footer" })
		.getByRole("link")
		.evaluateAll((els) => {
			const lines = new Map<number, number>();
			for (const el of els) {
				const top = Math.round(el.getBoundingClientRect().top);
				lines.set(top, (lines.get(top) ?? 0) + 1);
			}
			return [...lines.values()];
		});
}

test.describe("footer links", () => {
	for (const { width, lines } of [
		{ width: 320, lines: [3, 3] },
		{ width: 375, lines: [3, 3] },
		{ width: 768, lines: [3, 3] },
		{ width: 1024, lines: [6] },
		{ width: 1440, lines: [6] },
	]) {
		test(`at ${width} px no link stands alone on a line`, async ({ page }) => {
			await page.setViewportSize({ width, height: HEIGHT });
			expect(await linksPerLine(page)).toEqual(lines);
		});
	}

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

	for (const { width, size } of [
		{ width: 320, size: "175%" },
		{ width: 320, size: "200%" },
		{ width: 375, size: "200%" },
		{ width: 412, size: "200%" },
	]) {
		test(`at ${width} px with text of ${size}: no sideways scroll`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: HEIGHT });
			await linkHeights(page);
			const sideways = await page.evaluate((fontSize) => {
				document.documentElement.style.fontSize = fontSize;
				return document.documentElement.scrollWidth - window.innerWidth;
			}, size);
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
