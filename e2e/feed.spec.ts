import type { Page } from "@playwright/test";
import type { RawFeedResponse } from "../src/types/feed";
import { expect, test } from "./fixtures";
import {
	EMPTY_FEED,
	FEED,
	PNG_1X1,
	STORY_IMAGE_ORIGIN,
	UNICODE_TITLE,
} from "./mockData";

const ITEMS = FEED.items ?? [];
/** The count line of the full mock feed. */
const FULL_COUNT = `${ITEMS.length} stories`;

const HTTP_SERVER_ERROR = 500;

test.describe("news feed", () => {
	test("shows loading, then every story with its link", async ({
		page,
		api,
	}) => {
		const release = api.hold("GET /api/feed");
		await page.goto("/");
		const main = page.getByRole("main");

		await expect(
			main.getByText("Loading news...", { exact: true }),
		).toBeAttached();
		release();
		await expect(
			main.getByRole("heading", { name: "Latest news", exact: true }),
		).toBeVisible();
		await expect(main.getByText(FULL_COUNT)).toBeVisible();

		expect(ITEMS.length).toBeGreaterThan(1);
		for (const item of ITEMS) {
			await expect(
				main.getByRole("link", {
					name: `Read more: ${item.title}`,
					exact: true,
				}),
			).toHaveAttribute("href", `/news/${item.id}`);
		}
		// Unicode comes through as text, not mangled
		await expect(
			main.getByRole("heading", { name: UNICODE_TITLE, exact: true }),
		).toBeVisible();
		await expect(
			main.getByText("Loading news...", { exact: true }),
		).toHaveCount(0);
	});

	test("a server error shows the error state, and Try again loads the feed", async ({
		page,
		api,
	}) => {
		api.set("GET /api/feed", {
			status: HTTP_SERVER_ERROR,
			body: { error: "boom" },
		});
		await page.goto("/");
		const main = page.getByRole("main");

		await expect(
			main.getByRole("heading", { name: "Failed to load feed", exact: true }),
		).toBeVisible();
		await expect(main.getByText("boom")).toHaveCount(0);
		// One automatic retry before the error is shown
		expect(api.count("GET /api/feed")).toBe(2);

		api.set("GET /api/feed", { status: 200, body: FEED });
		await main.getByRole("button", { name: "Try again", exact: true }).click();
		await expect(main.getByText(FULL_COUNT)).toBeVisible();
	});

	test("an empty feed shows the empty state with Refresh", async ({
		page,
		api,
	}) => {
		api.set("GET /api/feed", { status: 200, body: EMPTY_FEED });
		await page.goto("/");
		const main = page.getByRole("main");

		await expect(
			main.getByRole("heading", { name: "Nothing here yet", exact: true }),
		).toBeVisible();
		await expect(main.getByText("0 stories")).toBeVisible();

		api.set("GET /api/feed", { status: 200, body: FEED });
		await main.getByRole("button", { name: "Refresh", exact: true }).click();
		await expect(main.getByText(FULL_COUNT)).toBeVisible();
	});
});

const LONG_TITLE =
	"A row story with a long title that needs two lines next to its picture on a phone screen";

/** A lead with a picture, a row with one, one without, one with an http picture. */
const PICTURE_FEED: RawFeedResponse = {
	title: "Hacker News",
	cursor: null,
	items: [
		{
			id: "pic-1",
			title: "Lead story with a picture",
			link: "https://news.example/p1",
			pubDate: "2026-12-16T10:00:00Z",
			image: `${STORY_IMAGE_ORIGIN}/lead.png`,
		},
		{
			id: "pic-2",
			title: LONG_TITLE,
			link: "https://news.example/p2",
			pubDate: "2026-12-16T09:00:00Z",
			image: `${STORY_IMAGE_ORIGIN}/row.png`,
		},
		{
			id: "pic-3",
			title: "Row story without a picture",
			link: "https://news.example/p3",
			pubDate: "2026-12-16T08:00:00Z",
			image: null,
		},
		{
			id: "pic-4",
			title: "Row story with an http picture",
			link: "https://news.example/p4",
			pubDate: "2026-12-16T07:00:00Z",
			image: "http://img.example/plain.png",
		},
	],
};

const PICTURE = { status: 200, contentType: "image/png", body: PNG_1X1 };
const HTTP_NOT_FOUND = 404;

/** The story's card: the article that holds its «Read more» link. */
const storyCard = (page: Page, title: string) =>
	page
		.getByRole("main")
		.locator("article")
		.filter({
			has: page.getByRole("link", { name: `Read more: ${title}`, exact: true }),
		});

const PLACEHOLDER = '[data-testid="story-image-placeholder"]';

/** The feed page's own code chunk, built by Vite as `Feed-<hash>.js`. */
const FEED_CHUNK = /\/assets\/Feed-[\w-]+\.js$/;

/** How long the shell must be still before the feed's part of a cold load is measured. */
const SHELL_STILL_MS = 1000;

type ShiftWindow = Window & {
	__shifts?: { value: number; at: number }[];
	/** Takes the entries the observer has not delivered yet: its callback comes later. */
	__flushShifts?: () => void;
};

/** Runs in the page before anything else: keeps every layout shift not caused by input. */
function watchLayoutShifts() {
	const w = window as ShiftWindow;
	w.__shifts = [];
	const keep = (entries: PerformanceEntryList) => {
		for (const entry of entries) {
			const shift = entry as PerformanceEntry & {
				value: number;
				hadRecentInput: boolean;
			};
			if (!shift.hadRecentInput) {
				w.__shifts?.push({ value: shift.value, at: shift.startTime });
			}
		}
	};
	const observer = new PerformanceObserver((list) => keep(list.getEntries()));
	observer.observe({ type: "layout-shift", buffered: true });
	w.__flushShifts = () => keep(observer.takeRecords());
}

// Each runs inside the page on its own (page.evaluate sends only the function), so each flushes first

function msSinceLastShift() {
	const w = window as ShiftWindow;
	w.__flushShifts?.();
	return performance.now() - (w.__shifts?.at(-1)?.at ?? 0);
}

function shiftCount() {
	const w = window as ShiftWindow;
	w.__flushShifts?.();
	return (w.__shifts ?? []).length;
}

function shiftsSince(from: number) {
	const w = window as ShiftWindow;
	w.__flushShifts?.();
	return (w.__shifts ?? []).slice(from).map((s) => s.value);
}

/** An element's top relative to <main>: the shell above may still move the whole page. */
function topInMain(selector: string) {
	const main = document.querySelector("main");
	const el = document.querySelector(selector);
	if (!main || !el) return null;
	return el.getBoundingClientRect().top - main.getBoundingClientRect().top;
}

/** A phone and a laptop, each its full first screen; the laptop also with a feed that has no title. */
const COLD_LOADS = [
	{ width: 375, height: 812, feedTitle: true },
	{ width: 1280, height: 800, feedTitle: true },
	{ width: 1280, height: 800, feedTitle: false },
] as const;

/** True once the picture has loaded (a broken one has no natural width). */
const isLoaded = (page: Page, title: string) =>
	storyCard(page, title)
		.locator("img")
		.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);

test.describe("story pictures", () => {
	test.beforeEach(({ api }) => {
		api.set("GET /api/feed", { status: 200, body: PICTURE_FEED });
		api.set(`GET ${STORY_IMAGE_ORIGIN}/lead.png`, PICTURE);
		api.set(`GET ${STORY_IMAGE_ORIGIN}/row.png`, PICTURE);
	});

	test("show where the story has one, a placeholder elsewhere; http is never loaded", async ({
		page,
		api,
	}) => {
		await page.goto("/");
		const lead = storyCard(page, "Lead story with a picture");
		await expect(lead.locator("img")).toHaveAttribute("loading", "eager");
		await expect
			.poll(() => isLoaded(page, "Lead story with a picture"))
			.toBe(true);
		await expect.poll(() => isLoaded(page, LONG_TITLE)).toBe(true);

		for (const title of [
			"Row story without a picture",
			"Row story with an http picture",
		]) {
			const card = storyCard(page, title);
			await expect(card.locator("img")).toHaveCount(0);
			await expect(card.locator(PLACEHOLDER)).toHaveCount(1);
		}
		// The http picture is refused before it reaches a src: no request at all
		expect(api.calls.filter((c) => c.includes("plain.png"))).toEqual([]);
	});

	test("a click on a picture opens the story", async ({ page, api }) => {
		api.set("GET /api/article/pic-2", {
			status: 200,
			body: {
				url: "https://news.example/p2",
				title: LONG_TITLE,
				html: "<p>Body</p>",
			},
		});
		await page.goto("/");
		// The link's overlay lies on top of the picture (Playwright's own click would wait for the
		// img to be the hit target), so click the picture's spot the way a reader does
		const picture = storyCard(page, LONG_TITLE).locator("img");
		// Waits until the page stops moving (the top ad slot fills in after the auction)
		await picture.scrollIntoViewIfNeeded();
		const box = await picture.boundingBox();
		if (!box) throw new Error("no picture box");
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		const hit = await page.evaluate(
			([px, py]) =>
				document.elementFromPoint(px, py)?.getAttribute("aria-label"),
			[x, y],
		);
		expect(hit).toBe(`Read more: ${LONG_TITLE}`);
		await page.mouse.click(x, y);
		await expect(page).toHaveURL(/\/news\/pic-2$/);
	});

	test("a slow picture does not move the feed", async ({ page, api }) => {
		const release = api.hold(`GET ${STORY_IMAGE_ORIGIN}/row.png`);
		await page.goto("/");
		const row = storyCard(page, LONG_TITLE);
		const next = storyCard(page, "Row story without a picture");
		await expect(row.locator("img")).toBeAttached();
		// Relative to the row itself: the top ad slot may still fill in and move the whole page
		// Both boxes in one call, so the page cannot move between the two readings
		const shape = async () => {
			const nextCard = await next.elementHandle();
			return row.evaluate((r, n) => {
				const own = r.getBoundingClientRect();
				const below = (n as Element).getBoundingClientRect();
				return {
					width: own.width,
					height: own.height,
					nextOffset: below.top - own.top,
				};
			}, nextCard);
		};
		const before = await shape();

		release();
		await expect.poll(() => isLoaded(page, LONG_TITLE)).toBe(true);
		expect(await shape()).toEqual(before);
	});

	for (const [name, answer] of [
		["a 404", { status: HTTP_NOT_FOUND }],
		[
			"a text body",
			{
				status: 200,
				contentType: "text/plain",
				body: Buffer.from("not a picture"),
			},
		],
	] as const) {
		test(`a broken picture (${name}) gives way to the placeholder, with no error from the app`, async ({
			page,
			api,
		}) => {
			const errors: string[] = [];
			page.on("console", (message) => {
				// The browser's own line for the failed load is expected; anything else is ours
				if (
					message.type() === "error" &&
					!/Failed to load resource/i.test(message.text())
				) {
					errors.push(message.text());
				}
			});
			api.set(`GET ${STORY_IMAGE_ORIGIN}/row.png`, answer);
			await page.goto("/");
			const row = storyCard(page, LONG_TITLE);
			await expect(row.locator(PLACEHOLDER)).toHaveCount(1);
			await expect(row.locator("img")).toHaveCount(0);
			expect(errors).toEqual([]);
		});
	}

	for (const { width, height, feedTitle } of COLD_LOADS) {
		test(`at ${width} px a cold load does not move the page: slow feed code, then slow stories${feedTitle ? "" : " (no feed title)"}`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height });
			if (!feedTitle) {
				const { title: _omitted, ...untitled } = PICTURE_FEED;
				api.set("GET /api/feed", { status: 200, body: untitled });
			}
			// The feed's code arrives late, so the shell first shows its small loader
			let releaseChunk = () => {};
			const chunkGate = new Promise<void>((resolve) => {
				releaseChunk = resolve;
			});
			await page.route(FEED_CHUNK, async (route) => {
				await chunkGate;
				await route.fallback();
			});
			const releaseFeed = api.hold("GET /api/feed");
			await page.addInitScript(watchLayoutShifts);
			await page.goto("/");
			const main = page.getByRole("main");
			await expect(main.getByText("Loading…", { exact: true })).toBeVisible();
			// The shell's own moves (the top ad slot filling in or turning into its slim empty bar)
			// are not the feed's: count from the moment the shell has been still for a while.
			// Assumes the mocked auction ends well within that time (it answers at once here)
			await expect
				.poll(() => page.evaluate(msSinceLastShift), { intervals: [250] })
				.toBeGreaterThan(SHELL_STILL_MS);
			const shellShifts = await page.evaluate(shiftCount);

			releaseChunk();
			await expect(page.getByTestId("feed-skeleton-lead")).toBeVisible();
			const skeletonTop = await page.evaluate(
				topInMain,
				'[data-testid="feed-skeleton-lead"]',
			);

			releaseFeed();
			await expect
				.poll(() => isLoaded(page, "Lead story with a picture"))
				.toBe(true);
			// The skeleton's lead card stood where the real one lands
			expect(skeletonTop).not.toBeNull();
			expect(await page.evaluate(topInMain, "main article")).toBeCloseTo(
				skeletonTop ?? Number.NaN,
				0,
			);
			expect(await page.evaluate(shiftsSince, shellShifts)).toEqual([]);
		});
	}

	for (const width of [320, 375, 768, 1024, 1280]) {
		test(`at ${width} px: no sideways scroll, and the picture leaves the title most of the row`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 900 });
			await page.goto("/");
			const title = storyCard(page, LONG_TITLE).getByRole("heading");
			await expect(title).toBeVisible();

			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			);
			expect(overflow).toBeLessThanOrEqual(0);

			// The picture never squeezes the text: the title keeps most of the row
			const card = await storyCard(page, LONG_TITLE).boundingBox();
			const text = await title.boundingBox();
			if (!card || !text) throw new Error("no box");
			expect(text.width).toBeGreaterThanOrEqual(card.width / 2);
			// …and the long title fills its two clamped lines instead of one squeezed line
			const lines = await title.evaluate((el) =>
				Math.round(
					el.getBoundingClientRect().height /
						Number.parseFloat(getComputedStyle(el).lineHeight),
				),
			);
			expect(lines).toBeGreaterThanOrEqual(1);
			expect(lines).toBeLessThanOrEqual(2);
			if (width < 768) expect(lines).toBe(2);
		});
	}
});
