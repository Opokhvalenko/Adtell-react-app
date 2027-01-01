import type { Locator, Page } from "@playwright/test";
import type { ApiMock } from "./fixtures";
import {
	CLS_LIMIT,
	expect,
	readShifts,
	signIn,
	test,
	trackShifts,
} from "./fixtures";
import {
	AD_WAIT_MS,
	INLINE_SLOT_ID,
	numberedStories,
	ownAdAtAskedSize,
	RIGHT_SLOT_ID,
	TOP_SLOT_ID,
} from "./mockData";

/**
 * AFE-R86: below 354 px no banner tier fits, so the 320×50 phone banner (and the 300×250
 * rectangle below 334 px: 300 + two 16 px gutters + its 1 px frame on each side) was cropped
 * on the right by the page gutters. Below that width the ad rows now use the gutters; from
 * 354 px the boxes stay as they were.
 */

const PHONE_BANNER_W = 320;
const PHONE_BANNER_H = 50;
const RECTANGLE_W = 300;
const RECTANGLE_H = 250;
/** The narrowest width where the banner fits beside the gutters (`AD_FIT_MIN_PX`). */
const AD_FIT_WIDTH = 354;
/** The smallest supported phone. */
const PHONE_WIDTH = 320;
const PHONE_HEIGHT = 640;
/** A common small Android: the banner was cut, the rectangle already fitted. */
const SMALL_ANDROID_WIDTH = 340;
/** Narrow phones: the smallest supported width, a small Android, one pixel under the token. */
const NARROW_WIDTHS = [PHONE_WIDTH, SMALL_ANDROID_WIDTH, AD_FIT_WIDTH - 1];
/** The theme class on <html>. */
const DARK_CLASS = /(^|\s)dark(\s|$)/;
/** Sub-pixel layout noise. */
const LAYOUT_TOLERANCE_PX = 0.5;
/** The page gutter (`px-4`) and the column's give-back from `sm` on Ad Demo (`sm:-mx-2`). */
const GUTTER = "16px";
/** The page gutter from `sm` (`sm:px-6`). */
const GUTTER_SM = "24px";
const DEMO_COLUMN_MARGIN_SM = "-8px";
/** A desktop: sidebars instead of the in-feed slot; the Ad Demo column takes 8 px back. */
const WIDE_WIDTH = 1280;

/**
 * The top banner box at widths where it fits: in the middle of a phone, from sm at the left
 * edge of the content. Left and right of the slot's border box. Pinned on purpose: any move of the
 * banner at these widths (header, page width, gutters) must be a decision, not a side effect.
 * Phone widths also show the in-feed slot; 1280 shows the sidebars instead.
 */
const TOP_BOXES = [
	{ width: AD_FIT_WIDTH, left: 16, right: 338, gutter: GUTTER, inFeed: true },
	{ width: 375, left: 26.5, right: 348.5, gutter: GUTTER, inFeed: true },
	{ width: WIDE_WIDTH, left: 24, right: 996, gutter: GUTTER_SM, inFeed: false },
];

const STORIES = numberedStories("fit");
const ARTICLE_PATH = `/news/${STORIES[0].id}`;

function serveNews(api: ApiMock): void {
	api.set("GET /api/bid", ownAdAtAskedSize);
	api.set("GET /api/feed", {
		status: 200,
		body: { title: "Hacker News", cursor: null, items: STORIES },
	});
	api.set(`GET /api/article/${STORIES[0].id}`, {
		status: 200,
		body: { url: STORIES[0].link, html: "<p>Article body</p>" },
	});
}

type SlotFit = {
	innerWidth: number;
	innerHeight: number;
	slotLeft: number;
	slotRight: number;
	frameLeft: number;
	frameRight: number;
	viewport: number;
	sidewaysScroll: number;
};

/** The slot's creative frame is in and has its size (attached is not yet drawn). */
async function waitForFrameDrawn(slot: Locator): Promise<void> {
	const frame = slot.locator("iframe").first();
	await expect(frame).toBeAttached({ timeout: AD_WAIT_MS });
	await expect
		.poll(() => frame.evaluate((el) => el.getBoundingClientRect().width))
		.toBeGreaterThan(0);
}

/** The slot's boxes, its creative frame's edges and the page's sideways scroll. */
async function readFit(slot: Locator): Promise<SlotFit> {
	await waitForFrameDrawn(slot);
	return slot.evaluate((el) => {
		const box = el.getBoundingClientRect();
		const frame = el.querySelector("iframe")?.getBoundingClientRect();
		return {
			innerWidth: el.clientWidth,
			innerHeight: el.clientHeight,
			slotLeft: box.left,
			slotRight: box.right,
			frameLeft: frame?.left ?? Number.NaN,
			frameRight: frame?.right ?? Number.NaN,
			viewport: window.innerWidth,
			sidewaysScroll: document.documentElement.scrollWidth - window.innerWidth,
		};
	});
}

/** The creative is drawn at its size, inside the slot (which crops) and inside the screen. */
function expectWhole(fit: SlotFit, width: number, height: number): void {
	expect(fit.innerWidth).toBeGreaterThanOrEqual(width);
	expect(fit.innerHeight).toBeGreaterThanOrEqual(height);
	expect(fit.frameRight - fit.frameLeft).toBeGreaterThanOrEqual(width);
	expect(fit.frameLeft).toBeGreaterThanOrEqual(fit.slotLeft);
	expect(fit.frameRight).toBeLessThanOrEqual(fit.slotRight);
	expect(fit.frameLeft).toBeGreaterThanOrEqual(0);
	expect(fit.frameRight).toBeLessThanOrEqual(fit.viewport);
	expect(fit.sidewaysScroll).toBe(0);
}

type RowStyle = { tag: string; paddingLeft: string; marginLeft: string };

/** The row an ad sits in: slot → its labelled wrapper → the row (aside, in-feed row, column). */
async function readRow(slot: Locator): Promise<RowStyle> {
	return slot.evaluate((el) => {
		const row = el.parentElement?.parentElement;
		const style = row ? getComputedStyle(row) : null;
		return {
			tag: row?.tagName ?? "",
			paddingLeft: style?.paddingLeft ?? "",
			marginLeft: style?.marginLeft ?? "",
		};
	});
}

/**
 * The row's tag and one of its sides. The tag proves the right element was read: a default
 * `0px` from some other element would pass a margin check silently.
 */
async function expectRow(
	slot: Locator,
	tag: string,
	side: "paddingLeft" | "marginLeft",
	value: string,
): Promise<void> {
	const row = await readRow(slot);
	expect(row.tag).toBe(tag);
	expect(row[side]).toBe(value);
}

/** The banner keeps its side frame and round corners where it fits beside the gutters. */
async function expectBannerFrame(slot: Locator): Promise<void> {
	const frame = await slot.evaluate((el) => {
		const style = getComputedStyle(el);
		return {
			border: style.borderLeftWidth,
			radius: Number.parseFloat(style.borderTopLeftRadius),
		};
	});
	expect(frame.border).toBe("1px");
	expect(frame.radius).toBeGreaterThan(0);
}

async function openReaderPage(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await expect(page.getByRole("main")).toBeVisible();
}

async function openAdDemo(page: Page, api: ApiMock): Promise<void> {
	await signIn(page, api);
	await page.goto("/ads/demo");
	await page.getByRole("button", { name: "Run again", exact: true }).click();
}

test.describe("ads fit a narrow phone (AFE-R86)", () => {
	for (const width of NARROW_WIDTHS) {
		test.describe(`at ${width} px`, () => {
			test.use({ viewport: { width, height: PHONE_HEIGHT } });

			test("Home: the top banner and the in-feed rectangle show whole", async ({
				page,
				api,
			}) => {
				serveNews(api);
				await openReaderPage(page, "/");
				const top = await readFit(page.locator(`#${TOP_SLOT_ID}`));
				expectWhole(top, PHONE_BANNER_W, PHONE_BANNER_H);
				const inline = page.locator(`#${INLINE_SLOT_ID}`);
				await inline.scrollIntoViewIfNeeded();
				expectWhole(await readFit(inline), RECTANGLE_W, RECTANGLE_H);
			});

			test("a story: the top banner and the rectangle under it show whole", async ({
				page,
				api,
			}) => {
				serveNews(api);
				await openReaderPage(page, ARTICLE_PATH);
				expectWhole(
					await readFit(page.locator(`#${TOP_SLOT_ID}`)),
					PHONE_BANNER_W,
					PHONE_BANNER_H,
				);
				const inline = page.locator(`#${INLINE_SLOT_ID}`);
				await inline.scrollIntoViewIfNeeded();
				expectWhole(await readFit(inline), RECTANGLE_W, RECTANGLE_H);
			});

			test("Ad Demo: both slots show whole", async ({ page, api }) => {
				serveNews(api);
				await openAdDemo(page, api);
				expectWhole(
					await readFit(page.locator(`#${TOP_SLOT_ID}`)),
					PHONE_BANNER_W,
					PHONE_BANNER_H,
				);
				expectWhole(
					await readFit(page.locator(`#${RIGHT_SLOT_ID}`)),
					RECTANGLE_W,
					RECTANGLE_H,
				);
			});
		});
	}

	for (const { width, left, right, gutter, inFeed } of TOP_BOXES) {
		test(`at ${width} px Home keeps the gutters and the top banner box`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: PHONE_HEIGHT });
			serveNews(api);
			await openReaderPage(page, "/");
			const top = page.locator(`#${TOP_SLOT_ID}`);
			await waitForFrameDrawn(top);
			const box = await top.evaluate((el) => {
				const r = el.getBoundingClientRect();
				return { left: r.left, right: r.right };
			});
			expect(Math.abs(box.left - left)).toBeLessThanOrEqual(
				LAYOUT_TOLERANCE_PX,
			);
			expect(Math.abs(box.right - right)).toBeLessThanOrEqual(
				LAYOUT_TOLERANCE_PX,
			);
			await expectRow(top, "ASIDE", "paddingLeft", gutter);
			await expectBannerFrame(top);
			if (inFeed) {
				const inline = page.locator(`#${INLINE_SLOT_ID}`);
				await inline.scrollIntoViewIfNeeded();
				await expectRow(inline, "DIV", "marginLeft", "0px");
			}
		});
	}

	test.describe(`at ${AD_FIT_WIDTH} px`, () => {
		test.use({ viewport: { width: AD_FIT_WIDTH, height: PHONE_HEIGHT } });

		test("a story keeps the gutters around both ads", async ({ page, api }) => {
			serveNews(api);
			await openReaderPage(page, ARTICLE_PATH);
			const top = page.locator(`#${TOP_SLOT_ID}`);
			await waitForFrameDrawn(top);
			await expectRow(top, "ASIDE", "paddingLeft", GUTTER);
			await expectBannerFrame(top);
			const inline = page.locator(`#${INLINE_SLOT_ID}`);
			await inline.scrollIntoViewIfNeeded();
			await expectRow(inline, "DIV", "paddingLeft", GUTTER);
		});
	});

	for (const { width, margin } of [
		{ width: AD_FIT_WIDTH, margin: "0px" },
		{ width: WIDE_WIDTH, margin: DEMO_COLUMN_MARGIN_SM },
	]) {
		test(`at ${width} px Ad Demo keeps its column and the banner frame`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: PHONE_HEIGHT });
			serveNews(api);
			await openAdDemo(page, api);
			const top = page.locator(`#${TOP_SLOT_ID}`);
			await waitForFrameDrawn(top);
			await expectRow(top, "DIV", "marginLeft", margin);
			await expectBannerFrame(top);
		});
	}

	for (const scheme of ["light", "dark"] as const) {
		test(`at ${PHONE_WIDTH} px the «No ad right now» bar is whole (${scheme})`, async ({
			page,
			api,
		}) => {
			await page.emulateMedia({ colorScheme: scheme });
			await page.setViewportSize({ width: PHONE_WIDTH, height: PHONE_HEIGHT });
			serveNews(api);
			// Nothing answers in time, so the top slot ends as the bar
			api.hold("GET /api/bid");
			await openReaderPage(page, "/");
			const html = page.locator("html");
			if (scheme === "dark") await expect(html).toHaveClass(DARK_CLASS);
			else await expect(html).not.toHaveClass(DARK_CLASS);
			// index.css says `light dark`; one keyword means the head script set the theme
			await expect(html).toHaveCSS("color-scheme", scheme);
			const bar = page.locator(`#${TOP_SLOT_ID} [data-ad-fallback]`);
			await expect(bar).toBeVisible({ timeout: AD_WAIT_MS });
			const fit = await bar.evaluate((el) => {
				const r = el.getBoundingClientRect();
				// The words themselves (a text node in the bar): none of them past its edges
				const range = document.createRange();
				range.selectNodeContents(el);
				const text = range.getBoundingClientRect();
				return {
					left: r.left,
					right: r.right,
					width: r.width,
					textLeft: text.left,
					textRight: text.right,
					viewport: window.innerWidth,
					sidewaysScroll:
						document.documentElement.scrollWidth - window.innerWidth,
				};
			});
			// Edge to edge, like the banner it stands in for
			expect(fit.width).toBeGreaterThanOrEqual(PHONE_WIDTH);
			expect(fit.left).toBeGreaterThanOrEqual(0);
			expect(fit.right).toBeLessThanOrEqual(fit.viewport);
			expect(fit.textLeft).toBeGreaterThanOrEqual(fit.left);
			expect(fit.textRight).toBeLessThanOrEqual(fit.right);
			expect(fit.sidewaysScroll).toBe(0);
		});
	}

	test(`at ${PHONE_WIDTH} px a cold Home load does not shift the page`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width: PHONE_WIDTH, height: PHONE_HEIGHT });
		serveNews(api);
		await trackShifts(page);
		await openReaderPage(page, "/");
		// The stories and the ad both in: the shifts they could cause are counted
		await expect(
			page.getByText(STORIES[1].title, { exact: true }),
		).toBeVisible();
		await waitForFrameDrawn(page.locator(`#${TOP_SLOT_ID}`));
		expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);
	});
});
