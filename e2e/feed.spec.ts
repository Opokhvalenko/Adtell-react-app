import type { Page, Request } from "@playwright/test";
import type { RawFeedResponse } from "../src/types/feed";
import { CLS_LIMIT, expect, type MockResponse, test } from "./fixtures";
import {
	EMPTY_FEED,
	FEED,
	OWN_AD,
	PNG_1X1,
	STORY_IMAGE_ORIGIN,
	UNICODE_TITLE,
} from "./mockData";

const ITEMS = FEED.items ?? [];
/** The count line of the full mock feed. */
const FULL_COUNT = `${ITEMS.length} stories`;

const HTTP_SERVER_ERROR = 500;
/** Tailwind's sr-only box is 1 px wide; a visible text would be wider. */
const SR_ONLY_MAX_PX = 1;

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
			const link = main.getByRole("link", {
				name: `Read more: ${item.title}`,
				exact: true,
			});
			await expect(link).toHaveAttribute("href", `/news/${item.id}`);
			// Lighthouse link-text reads innerText, so the title must be in it
			await expect(link).toContainText(item.title, { useInnerText: true });
			// ...but only for machines: the title text stays visually hidden
			const hidden = await link
				.getByText(`: ${item.title}`, { exact: true })
				.boundingBox();
			expect(hidden?.width).toBeLessThanOrEqual(SR_ONLY_MAX_PX);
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
			main.getByRole("heading", {
				name: "Couldn’t load the news",
				exact: true,
			}),
		).toBeVisible();
		await expect(main.getByText("boom")).toHaveCount(0);
		// One automatic retry before the error is shown
		expect(api.count("GET /api/feed")).toBe(2);

		api.set("GET /api/feed", { status: 200, body: FEED });
		await main.getByRole("button", { name: "Try again", exact: true }).click();
		await expect(main.getByText(FULL_COUNT)).toBeVisible();
	});

	test("Try again with the keyboard keeps the button in place and focused while it runs, then focuses the title", async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width: 375, height: 667 });
		api.set("GET /api/feed", {
			status: HTTP_SERVER_ERROR,
			body: { error: "boom" },
		});
		await page.goto("/");
		const main = page.getByRole("main");
		const retry = main.getByRole("button", { name: "Try again", exact: true });
		await expect(retry).toBeVisible();
		const before = await retry.boundingBox();

		api.set("GET /api/feed", { status: 200, body: FEED });
		const release = api.hold("GET /api/feed");
		await retry.focus();
		await page.keyboard.press("Enter");
		await expect(main.getByRole("alert")).toHaveText("Trying again…");
		await expect(retry).toBeFocused();
		await expect(retry).toHaveAttribute("aria-disabled", "true");
		// The shorter line keeps the height of the error text
		expect(await retry.boundingBox()).toEqual(before);

		release();
		await expect(main.getByText(FULL_COUNT)).toBeVisible();
		await expect(
			main.getByRole("heading", { name: "Latest news", exact: true }),
		).toBeFocused();
		expect(api.count("GET /api/feed")).toBe(3);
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

/** A lead title of the usual length: 3 lines on a phone, 2 from `sm`, like most real ones. */
const COLD_LEAD_TITLE =
	"Lead story with a picture and a headline of a usual length";
/**
 * Row titles of the usual length: 2 lines next to the picture on a phone, 1 on a laptop.
 * Usual, not every: a longer title, a tag pill or an excerpt still makes a real row taller
 * than its skeleton row, and the rows below move down (accepted in the plan).
 */
const COLD_ROW_TITLES = [
	"Row story with a title of usual length",
	"Row story with no picture, usual length",
	"Row story with an http picture, usual",
];

/** The picture feed with titles of the usual length, so the skeleton can match them. */
const COLD_FEED: RawFeedResponse = {
	...PICTURE_FEED,
	items: (PICTURE_FEED.items ?? []).map((item, index) => ({
		...item,
		title:
			index === 0
				? COLD_LEAD_TITLE
				: (COLD_ROW_TITLES[index - 1] ?? item.title),
	})),
};

/** A phone and a laptop, each its full first screen; the laptop also with a feed that has no title. */
const COLD_LOADS = [
	{ width: 375, height: 812, feedTitle: true, leadLines: 3, rowLines: 2 },
	{ width: 1280, height: 800, feedTitle: true, leadLines: 2, rowLines: 1 },
	{ width: 1280, height: 800, feedTitle: false, leadLines: 2, rowLines: 1 },
] as const;

/** The smallest laptop screen the lead title must fit in. */
const SMALL_LAPTOP = { width: 1024, height: 768 };
/**
 * The top slot's banner at 1024, as on the live site: it sets how far down the lead starts.
 * Written out, not taken from WIDE_BANNER_SIZES (src/components/ads/placements.ts): the test
 * stands for the live page, so a change there must fail here, not move with it.
 */
const BILLBOARD = { w: 970, h: 90 } as const;

/** Our own ad server fills the top banner; the other slots get «no ad». */
function billboardOnly(request: Request): MockResponse {
	const size = new URL(request.url()).searchParams.get("size");
	return size === `${BILLBOARD.w}x${BILLBOARD.h}`
		? { status: 200, body: { ...OWN_AD, ...BILLBOARD } }
		: { status: 204 };
}

/** How far a story row may land from its skeleton row: real titles vary, the mock's match. */
const ROW_SHIFT_PX = 8;
/** The first rows checked: the ones a phone shows in its first screen or just below. */
const CHECKED_ROWS = 2;

/** Tops of every match relative to <main>, in document order. */
function topsInMain(selector: string) {
	const main = document.querySelector("main");
	if (!main) return [];
	const mainTop = main.getBoundingClientRect().top;
	return Array.from(
		document.querySelectorAll(selector),
		(el) => el.getBoundingClientRect().top - mainTop,
	);
}

/** How many lines a title takes: its height over its line height. */
function lineCount(el: Element) {
	const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
	return Math.round(el.getBoundingClientRect().height / lineHeight);
}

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

	// Only a Vercel build asks the image service. Here it would get the app's HTML and fall
	// back to the source picture, which hides the mistake; so the request itself is checked.
	test("outside Vercel the source pictures load, never /_vercel/image", async ({
		page,
	}) => {
		const urls: string[] = [];
		page.on("request", (request) => urls.push(request.url()));
		await page.goto("/");
		await expect
			.poll(() => isLoaded(page, "Lead story with a picture"))
			.toBe(true);
		await expect.poll(() => isLoaded(page, LONG_TITLE)).toBe(true);
		for (const [title, file] of [
			["Lead story with a picture", "lead.png"],
			[LONG_TITLE, "row.png"],
		]) {
			await expect(storyCard(page, title).locator("img")).toHaveAttribute(
				"src",
				`${STORY_IMAGE_ORIGIN}/${file}`,
			);
		}
		expect(urls.filter((url) => url.includes("/_vercel/image"))).toEqual([]);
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

	for (const { width, height, feedTitle, leadLines, rowLines } of COLD_LOADS) {
		test(`at ${width} px a cold load does not move the page: slow feed code, then slow stories${feedTitle ? "" : " (no feed title)"}`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height });
			if (feedTitle) {
				api.set("GET /api/feed", { status: 200, body: COLD_FEED });
			} else {
				const { title: _omitted, ...untitled } = COLD_FEED;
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
			// The shell's own moves (the top ad slot filling in)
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
			const skeletonRowTops = await page.evaluate(
				topsInMain,
				'[data-testid="feed-skeleton-row"]',
			);

			releaseFeed();
			await expect.poll(() => isLoaded(page, COLD_LEAD_TITLE)).toBe(true);
			// The mock titles take the usual number of lines, so the skeleton can match them
			const titles = page.getByRole("main").locator("article h2");
			expect(await titles.first().evaluate(lineCount)).toBe(leadLines);
			for (let row = 1; row <= CHECKED_ROWS; row++) {
				expect(await titles.nth(row).evaluate(lineCount)).toBe(rowLines);
			}
			// Every skeleton row stood where its story row lands. Article 0 is the lead card, so
			// story row N is article N
			const rowTops = (await page.evaluate(topsInMain, "main article")).slice(
				1,
				1 + CHECKED_ROWS,
			);
			expect(skeletonRowTops.length).toBeGreaterThanOrEqual(CHECKED_ROWS);
			rowTops.forEach((top, row) => {
				expect(
					Math.abs(top - (skeletonRowTops[row] ?? Number.NaN)),
					`row ${row + 1}`,
				).toBeLessThanOrEqual(ROW_SHIFT_PX);
			});
			// The skeleton's lead card stood where the real one lands
			expect(skeletonTop).not.toBeNull();
			expect(await page.evaluate(topInMain, "main article")).toBeCloseTo(
				skeletonTop ?? Number.NaN,
				0,
			);
			expect(await page.evaluate(shiftsSince, shellShifts)).toEqual([]);
		});
	}

	test("at 1024×768 a 2-line lead title ends inside the first screen (AFE-R71)", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(SMALL_LAPTOP);
		api.set("GET /api/feed", { status: 200, body: COLD_FEED });
		api.set("GET /api/bid", billboardOnly);
		await page.addInitScript(watchLayoutShifts);
		await page.goto("/");
		await expect.poll(() => isLoaded(page, COLD_LEAD_TITLE)).toBe(true);
		// The top ad slot settles first: its height moves the lead
		await expect
			.poll(() => page.evaluate(msSinceLastShift), { intervals: [250] })
			.toBeGreaterThan(SHELL_STILL_MS);
		const title = page.getByRole("main").locator("article h2").first();
		expect(await title.evaluate(lineCount)).toBe(2);
		// The top banner, at its full size, is what pushes the lead down on the live site
		const banner = page.locator("aside iframe").first();
		await expect(banner).toBeVisible();
		const bannerBox = await banner.boundingBox();
		expect(bannerBox?.width).toBe(BILLBOARD.w);
		expect(bannerBox?.height).toBe(BILLBOARD.h);
		const box = await title.boundingBox();
		expect(box).not.toBeNull();
		expect((box?.y ?? Number.NaN) + (box?.height ?? 0)).toBeLessThanOrEqual(
			SMALL_LAPTOP.height,
		);
	});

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
			// …and the long title takes two to five lines on a phone and up to two from sm
			const lines = await title.evaluate((el) =>
				Math.round(
					el.getBoundingClientRect().height /
						Number.parseFloat(getComputedStyle(el).lineHeight),
				),
			);
			expect(lines).toBeGreaterThanOrEqual(1);
			expect(lines).toBeLessThanOrEqual(width < 640 ? 5 : 2);
			if (width < 640) expect(lines).toBeGreaterThanOrEqual(2);
		});
	}

	/**
	 * The count line on the narrowest phones. Zone and language are fixed: the stamp is printed
	 * in the visitor's own, and «30 Sept 2026, 00:00» is the widest en-GB one (a two-digit day;
	 * «Sept», four letters, is how Chromium's ICU data writes September). 120 stories gives the
	 * count three digits.
	 */
	test.describe("count line", () => {
		test.use({ timezoneId: "UTC", locale: "en-GB" });

		const WIDEST_STAMP = "2026-09-30T00:00:00Z";
		const WIDEST_COUNT = 120;
		/** Room the line keeps to its right edge, so a wider font or count still fits. */
		const SPARE_PX = 8;
		const coldItems = COLD_FEED.items ?? [];
		/** The cold-load feed, every story stamped with the widest date, filled up to 120 stories. */
		const WIDEST_FEED: RawFeedResponse = {
			...COLD_FEED,
			items: Array.from({ length: WIDEST_COUNT }, (_, index) => ({
				...(coldItems[index] ?? {
					id: `count-${index}`,
					title: `Filler story ${index}`,
					link: `https://news.example/count-${index}`,
				}),
				pubDate: WIDEST_STAMP,
			})),
		};
		const COUNT_TEXT = `${WIDEST_COUNT} stories · Latest 30 Sept 2026, 00:00`;

		test.beforeEach(({ api }) => {
			api.set("GET /api/feed", { status: 200, body: WIDEST_FEED });
		});

		for (const width of [320, 375, 1280]) {
			test(`at ${width} px the widest count line stays on one line, whole, with room to spare`, async ({
				page,
			}) => {
				await page.setViewportSize({ width, height: 900 });
				await page.goto("/");
				const count = page.getByTestId("feed-count");
				await expect(count).toHaveText(COUNT_TEXT);
				// The measure below is for the real font, not the fallback
				await page.evaluate(() => document.fonts.ready);
				expect(
					await page.evaluate(() => {
						let loaded = false;
						document.fonts.forEach((face) => {
							if (
								face.family.replaceAll('"', "") === "Inter" &&
								face.weight === "400" &&
								face.status === "loaded"
							)
								loaded = true;
						});
						return loaded;
					}),
				).toBe(true);

				const box = await count.evaluate((el) => {
					const range = document.createRange();
					range.selectNodeContents(el);
					return {
						lines: Math.round(
							el.getBoundingClientRect().height /
								Number.parseFloat(getComputedStyle(el).lineHeight),
						),
						scroll: el.scrollWidth,
						client: el.clientWidth,
						text: range.getBoundingClientRect().width,
					};
				});
				expect(box.lines).toBe(1);
				// Not cut by the ellipsis: the whole text fits its box
				expect(box.scroll).toBeLessThanOrEqual(box.client);
				expect(box.client - box.text).toBeGreaterThanOrEqual(SPARE_PX);
				const overflow = await page.evaluate(
					() => document.documentElement.scrollWidth - window.innerWidth,
				);
				expect(overflow).toBeLessThanOrEqual(0);
			});
		}

		test("at 320 px the lead card lands where its skeleton stood, and the load adds no layout shift", async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width: 320, height: 700 });
			const releaseFeed = api.hold("GET /api/feed");
			await page.addInitScript(watchLayoutShifts);
			await page.goto("/");
			await expect(page.getByTestId("feed-skeleton-lead")).toBeVisible();
			// The shell's own moves (the top ad slot) are not the count line's
			await expect
				.poll(() => page.evaluate(msSinceLastShift), { intervals: [250] })
				.toBeGreaterThan(SHELL_STILL_MS);
			const shellShifts = await page.evaluate(shiftCount);
			const skeletonTop = await page.evaluate(
				topInMain,
				'[data-testid="feed-skeleton-lead"]',
			);

			releaseFeed();
			await expect(page.getByTestId("feed-count")).toHaveText(COUNT_TEXT);
			await expect.poll(() => isLoaded(page, COLD_LEAD_TITLE)).toBe(true);
			expect(skeletonTop).not.toBeNull();
			expect(await page.evaluate(topInMain, "main article")).toBeCloseTo(
				skeletonTop ?? Number.NaN,
				0,
			);
			const shifts = await page.evaluate(shiftsSince, shellShifts);
			expect(shifts.reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(
				CLS_LIMIT,
			);
		});
	});
});

test.describe("intro line under the heading", () => {
	const INTRO = "The ads here are a live auction demo";

	for (const width of [320, 375, 1280]) {
		test(`at ${width} px it is one line and opens Ad Demo`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 900 });
			await page.goto("/");
			const intro = page
				.getByRole("main")
				.getByRole("link", { name: INTRO, exact: true });
			await expect(intro).toBeVisible();
			// The measure below is for the real font, not the fallback
			await page.evaluate(() => document.fonts.ready);
			expect(await intro.evaluate((el) => el.getClientRects().length)).toBe(1);

			await intro.click();
			await expect(page).toHaveURL(/\/ads\/demo$/);
			await expect(
				page.getByRole("heading", { level: 1, name: "Ad Demo" }),
			).toBeVisible();
		});
	}
});
