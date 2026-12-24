import type { Request } from "@playwright/test";
import { expect, test } from "./fixtures";
import { OWN_AD } from "./mockData";

/**
 * AFE-R79: the top slot ends as the «No ad right now» bar when nothing answers in time. When the
 * feed then mounts its in-feed slot, the next auction must leave the bar alone: growing it back
 * moved the whole page (56 px at 1024, 16 px at 375). Another page tries the slot again.
 */

/** Slot ids as in `placements.ts`; importing it here needs the app's global types. */
const TOP_SLOT_ID = "ad-top-adtelligent";
const INLINE_SLOT_ID = "ad-mobile-bidmatic";
/** Enough stories for the in-feed slot (`IN_FEED_AD_AFTER` in Feed is 6). */
const STORY_COUNT = 12;
/** Longer than the own ad server's 2 s limit plus the auction's end, well inside a test. */
const AD_WAIT_MS = 10_000;
/** Sub-pixel noise in a layout box; a real shift is whole pixels (the bug moved 16–56 px). */
const LAYOUT_TOLERANCE_PX = 0.5;
/** Frames to wait after the in-feed ad, so a move it causes is drawn and sampled. */
const SETTLE_FRAMES = 2;

const STORIES = Array.from({ length: STORY_COUNT }, (_, i) => ({
	id: `bar-${i}`,
	title: `Story number ${i}`,
	link: `https://news.example/bar-${i}`,
	pubDate: "2026-12-08T10:00:00Z",
	content: null,
}));

/** The own ad server's ad at the size the slot asks for. */
function ownAdAtAskedSize(request: Request) {
	const [w, h] = (new URL(request.url()).searchParams.get("size") ?? "")
		.split("x")
		.map(Number);
	return {
		status: 200,
		body: { ...OWN_AD, w: w || OWN_AD.w, h: h || OWN_AD.h },
	};
}

type BarWindow = Window & { __mainTops?: number[] };

/**
 * Runs in the page before anything else: the top of <main> on every frame. A layout-shift
 * score is a unitless fraction (and leaves out shifts right after input), so it cannot bound a
 * move in pixels; the top on every frame can.
 */
function sampleMainTop() {
	const w = window as BarWindow;
	w.__mainTops = [];
	const sample = () => {
		const main = document.querySelector("main");
		if (main) w.__mainTops?.push(main.getBoundingClientRect().top);
		requestAnimationFrame(sample);
	};
	requestAnimationFrame(sample);
}

/** Tops of <main> sampled from index `from` on. */
function mainTopsSince(from: number) {
	return ((window as BarWindow).__mainTops ?? []).slice(from);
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
		count: ((window as BarWindow).__mainTops ?? []).length,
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
		await page.addInitScript(sampleMainTop);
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
		expect(
			await top.evaluate((el) => el.getBoundingClientRect().height),
		).toBeGreaterThan(barHeight);
	});
}
