import type { Page } from "@playwright/test";
import { type ApiMock, expect, test } from "./fixtures";
import {
	AD_WAIT_MS,
	INLINE_SLOT_ID,
	numberedStories,
	ownAdAtAskedSize,
	RIGHT_SLOT_ID,
	TOP_SLOT_ID,
} from "./mockData";

/**
 * The top slot ends as the «No ad right now» bar when nothing answers in time. The bar keeps the
 * banner's reserved size: a slim bar moved the whole page up (16 px at 375, 56 px at 1024).
 * AFE-R79: when the feed then mounts its in-feed slot, the next auction must leave the bar alone.
 * Another page tries the slot again.
 */

/** Sub-pixel noise in a layout box; a real shift is whole pixels (the bug moved 16–56 px). */
const LAYOUT_TOLERANCE_PX = 0.5;
/** Frames to wait after the in-feed ad, so a move it causes is drawn and sampled. */
const SETTLE_FRAMES = 2;

const STORIES = numberedStories("bar");

type SlotFrame = { mainTop: number; slotHeight: number; bar: boolean };
type SlotWindow = Window & { __slotFrames?: SlotFrame[] };

/**
 * Runs in the page before anything else: on every frame, <main>'s top and the top slot's box.
 * A layout-shift score is a unitless fraction (and leaves out shifts right after input), so it
 * cannot bound a move in pixels; the top on every frame can.
 */
function sampleTopSlot(slotId: string) {
	const w = window as SlotWindow;
	w.__slotFrames = [];
	const sample = () => {
		const main = document.querySelector("main");
		const slot = document.getElementById(slotId);
		if (main && slot) {
			w.__slotFrames?.push({
				mainTop: main.getBoundingClientRect().top,
				slotHeight: slot.getBoundingClientRect().height,
				bar: slot.querySelector("[data-ad-fallback]") !== null,
			});
		}
		requestAnimationFrame(sample);
	};
	requestAnimationFrame(sample);
}

/** Tops of <main> sampled from frame `from` on. */
function mainTopsSince(from: number) {
	return ((window as SlotWindow).__slotFrames ?? [])
		.slice(from)
		.map((f) => f.mainTop);
}

/** Resolves after `count` more frames are drawn. */
async function waitFrames(count: number) {
	for (let i = 0; i < count; i += 1) {
		await new Promise((resolve) => requestAnimationFrame(resolve));
	}
}

/** How many tops are sampled so far, and the top of <main> now, read in the same frame. */
function mainTopNow() {
	return {
		count: ((window as SlotWindow).__slotFrames ?? []).length,
		top: document.querySelector("main")?.getBoundingClientRect().top ?? 0,
	};
}

for (const viewport of [
	{ width: 1024, height: 768 },
	{ width: 375, height: 812 },
]) {
	test(`at ${viewport.width} px the top bar stays when the feed's slot gets its auction; another page tries again`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize(viewport);
		api.set("GET /api/bid", ownAdAtAskedSize);
		api.set("GET /api/feed", {
			status: 200,
			body: { title: "Hacker News", cursor: null, items: STORIES },
		});
		api.set(`GET /api/article/${STORIES[0].id}`, {
			status: 200,
			body: { url: STORIES[0].link, html: "<p>Article body</p>" },
		});
		// Nothing answers the first auction in time; the feed comes later
		const releaseBid = api.hold("GET /api/bid");
		const releaseFeed = api.hold("GET /api/feed");
		await page.addInitScript(sampleTopSlot, TOP_SLOT_ID);
		await page.goto("/");

		const top = page.locator(`#${TOP_SLOT_ID}`);
		await expect(top.locator("[data-ad-fallback]")).toBeVisible({
			timeout: AD_WAIT_MS,
		});
		const barHeight = await top.evaluate(
			(el) => el.getBoundingClientRect().height,
		);
		const withBar = await page.evaluate(mainTopNow);

		// The ad server is back; the feed arrives and its slot gets an ad
		releaseBid();
		releaseFeed();
		await expect(page.locator(`#${INLINE_SLOT_ID} iframe`)).toBeAttached({
			timeout: AD_WAIT_MS,
		});

		await page.evaluate(waitFrames, SETTLE_FRAMES);

		await expect(top.locator("[data-ad-fallback]")).toBeVisible();
		await expect(top.locator("iframe")).toHaveCount(0);
		const heightAfter = await top.evaluate(
			(el) => el.getBoundingClientRect().height,
		);
		expect(Math.abs(heightAfter - barHeight)).toBeLessThanOrEqual(
			LAYOUT_TOLERANCE_PX,
		);
		const tops = await page.evaluate(mainTopsSince, withBar.count);
		expect(tops.length).toBeGreaterThanOrEqual(SETTLE_FRAMES);
		for (const t of tops) {
			expect(Math.abs(t - withBar.top)).toBeLessThanOrEqual(
				LAYOUT_TOLERANCE_PX,
			);
		}

		// A story is another page: the top slot is tried again and shows the ad
		await page
			.getByRole("main")
			.getByRole("link", {
				name: `Read more: ${STORIES[0].title}`,
				exact: true,
			})
			.click();
		await expect(page).toHaveURL(`/news/${STORIES[0].id}`);
		await expect(top.locator("iframe")).toBeAttached({ timeout: AD_WAIT_MS });
		await expect(top.locator("[data-ad-fallback]")).toHaveCount(0);
		// The ad takes the same reserved box the bar kept
		expect(
			await top.evaluate((el) => el.getBoundingClientRect().height),
		).toBeCloseTo(barHeight, 0);
	});
}

// outerHeight: the banner's height plus its 1px frame, top and bottom
for (const { width, outerHeight } of [
	{ width: 320, outerHeight: 52 },
	{ width: 375, outerHeight: 52 },
	{ width: 768, outerHeight: 92 },
	{ width: 1280, outerHeight: 92 },
]) {
	test(`at ${width} px an empty top slot keeps its ${outerHeight} px from first paint, so the page never moves`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width, height: 800 });
		api.set("GET /api/bid", ownAdAtAskedSize);
		api.set("GET /api/feed", {
			status: 200,
			body: { title: "Hacker News", cursor: null, items: STORIES },
		});
		// Nothing answers in time
		api.hold("GET /api/bid");
		await page.addInitScript(sampleTopSlot, TOP_SLOT_ID);
		await page.goto("/");

		const top = page.locator(`#${TOP_SLOT_ID}`);
		await expect(top.locator("[data-ad-fallback]")).toBeVisible({
			timeout: AD_WAIT_MS,
		});
		await page.evaluate(waitFrames, SETTLE_FRAMES);

		const frames = await page.evaluate(
			() => (window as SlotWindow).__slotFrames ?? [],
		);
		// Frames from before the bar and with it, so the switch itself is sampled
		expect(frames.filter((f) => !f.bar).length).toBeGreaterThan(0);
		expect(frames.filter((f) => f.bar).length).toBeGreaterThanOrEqual(
			SETTLE_FRAMES,
		);
		const firstTop = frames[0].mainTop;
		for (const f of frames) {
			expect(Math.abs(f.slotHeight - outerHeight)).toBeLessThanOrEqual(
				LAYOUT_TOLERANCE_PX,
			);
			expect(Math.abs(f.mainTop - firstTop)).toBeLessThanOrEqual(
				LAYOUT_TOLERANCE_PX,
			);
		}
	});
}

/**
 * From 1280 px the feed and a story have the same slots (top, right), so only the page
 * change can ask again. Slots that show an ad are left alone; a bar is kept when no ad can come.
 */
const WIDE = { width: 1280, height: 800 };
/** Long enough for an auction the page change would start: it asks within a few ticks. */
const QUIET_MS = 1500;
const PREBID_PATH = "/prebid/prebid.js";
const EMPTY_SLOT_TEXT = "No ad right now";

function mockFeedAndStory(api: ApiMock) {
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

async function openFirstStory(page: Page) {
	await page
		.getByRole("main")
		.getByRole("link", { name: `Read more: ${STORIES[0].title}`, exact: true })
		.click();
	await expect(page).toHaveURL(`/news/${STORIES[0].id}`);
	await expect(page.getByText("Article body", { exact: true })).toBeVisible();
}

/** Resolves true if the page asks the own ad server for an ad within `QUIET_MS`. */
function asksForAd(page: Page): Promise<boolean> {
	return page
		.waitForRequest((r) => new URL(r.url()).pathname === "/api/bid", {
			timeout: QUIET_MS,
		})
		.then(
			() => true,
			() => false,
		);
}

test.describe("at 1280 px a page change asks again for slots with another page's bar (AFE-R90)", () => {
	test("a story after an empty feed gets its ads", async ({ page, api }) => {
		await page.setViewportSize(WIDE);
		mockFeedAndStory(api);
		// Nothing answers the first auction in time
		const releaseBid = api.hold("GET /api/bid");
		await page.goto("/");

		const top = page.locator(`#${TOP_SLOT_ID}`);
		const right = page.locator(`#${RIGHT_SLOT_ID}`);
		await expect(top.locator("[data-ad-fallback]")).toBeVisible({
			timeout: AD_WAIT_MS,
		});
		await expect(right.locator("[data-ad-fallback]")).toBeVisible({
			timeout: AD_WAIT_MS,
		});
		const barHeight = await top.evaluate(
			(el) => el.getBoundingClientRect().height,
		);
		releaseBid();
		const asked = api.count("GET /api/bid");

		await openFirstStory(page);

		await expect(top.locator("iframe")).toBeAttached({ timeout: AD_WAIT_MS });
		await expect(right.locator("iframe")).toBeAttached({
			timeout: AD_WAIT_MS,
		});
		await expect(top.locator("[data-ad-fallback]")).toHaveCount(0);
		await expect(right.locator("[data-ad-fallback]")).toHaveCount(0);
		// One request per slot that showed the bar
		expect(api.count("GET /api/bid") - asked).toBe(2);
		expect(
			await top.evaluate((el) => el.getBoundingClientRect().height),
		).toBeCloseTo(barHeight, 0);
	});

	test("slots that show an ad are not asked for again, and the ad is not redrawn", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(WIDE);
		mockFeedAndStory(api);
		await page.goto("/");

		const topAd = page.locator(`#${TOP_SLOT_ID} iframe`);
		await expect(topAd).toBeAttached({ timeout: AD_WAIT_MS });
		await expect(page.locator(`#${RIGHT_SLOT_ID} iframe`)).toBeAttached({
			timeout: AD_WAIT_MS,
		});
		const frame = await topAd.elementHandle();
		const asked = api.count("GET /api/bid");

		const onStory = asksForAd(page);
		await openFirstStory(page);
		expect(await onStory).toBe(false);

		const backOnFeed = asksForAd(page);
		await page.goBack();
		await expect(page).toHaveURL("/");
		expect(await backOnFeed).toBe(false);

		expect(api.count("GET /api/bid")).toBe(asked);
		expect(await frame?.evaluate((el) => el.isConnected)).toBe(true);
	});

	test("when Prebid cannot load, a story keeps the labelled bar, not an empty box", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(WIDE);
		mockFeedAndStory(api);
		await page.route(`**${PREBID_PATH}`, (route) => route.abort());
		await page.goto("/");

		const bars = [TOP_SLOT_ID, RIGHT_SLOT_ID].map((id) =>
			page.locator(`#${id}`).getByText(EMPTY_SLOT_TEXT, { exact: true }),
		);
		for (const bar of bars) {
			await expect(bar).toBeVisible({ timeout: AD_WAIT_MS });
		}
		const asked = api.count("GET /api/bid");

		// The story's auction must try Prebid again, and that try fails too
		const retried = page.waitForEvent("requestfailed", {
			predicate: (r) => new URL(r.url()).pathname === PREBID_PATH,
			timeout: AD_WAIT_MS,
		});
		await openFirstStory(page);
		await retried;
		await page.evaluate(waitFrames, SETTLE_FRAMES);

		for (const bar of bars) await expect(bar).toBeVisible();
		expect(api.count("GET /api/bid")).toBe(asked);
	});
});
