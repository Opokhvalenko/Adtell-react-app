import type { Page } from "@playwright/test";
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
} from "./mockData";

/**
 * The end of a page is the lower ad and the footer. The ad stands right under the text; while the
 * page loads its end is not visible, so a short page does not pull it up into view.
 */
const VIEWPORTS = [
	{ width: 375, height: 812 },
	{ width: 768, height: 1024 },
	{ width: 1440, height: 900 },
] as const;
/** From here the reader's ads stand beside the page, and none under it. */
const SIDEBARS_WIDTH = 1280;
/** From here the two columns of sign-in are centred and their end stays visible. */
const LG_WIDTH = 1024;
/**
 * The page's own spacing is 93 px. In another font (Linux) the sign-in form can be one line shorter
 * than the height kept for it, and the centred column leaves half of that under it: 10 px more.
 */
const MAX_GAP_PX = 120;
const LOWER_AD = `#ad-house-bottom, #${INLINE_SLOT_ID}`;
/** `COLD_START_HINT_MS`, when the page's end comes back, and room for a busy computer. */
const END_IS_BACK_MS = 8000;
const SPARE_MS = 4000;

/** Longer than the auction's own 2 s limit. */
const SECOND_WIN_MS = 2500;
type AdEvent = { event: string; adUnitCode?: string };

const GONE = "gone";
const GONE_STORY = `GET /api/article/${GONE}`;
const STORY = "slow";
const MY_ADS_LIST = "GET /api/adserver/line-items";
const FEED = "GET /api/feed";

const main = (page: Page) => page.getByRole("main");
const footer = (page: Page) => page.locator("footer");
/** The first: a page's own loading state can take over while the session check still leaves. */
const loading = (page: Page) =>
	page.locator("main [data-page-loading]").first();
const title = (page: Page) => main(page).getByRole("heading", { level: 1 });

/** Holds a page's own file until the test lets it go. */
async function holdChunk(page: Page, chunk: string): Promise<() => void> {
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(`**/assets/${chunk}-*.js`, async (route) => {
		await held;
		await route.continue();
	});
	return release;
}

type Hold = (page: Page, api: ApiMock) => Promise<() => void>;
const file =
	(chunk: string): Hold =>
	(page) =>
		holdChunk(page, chunk);

/** Pages that can be shorter than a screen. */
const PAGES: {
	name: string;
	path: string;
	hold: Hold;
	/** The held request, sent once the page's own loading state is on the screen. */
	asks?: string;
	/** What is on the screen once the page is there. */
	arrived: string;
	/** Two slots of our own, at every width; the reader's lower ad is there only below 1280 px. */
	house: boolean;
}[] = [
	{
		name: "About",
		path: "/about",
		hold: file("AboutPage"),
		arrived: "main h1",
		house: false,
	},
	{
		name: "sign-in",
		path: "/login",
		hold: file("LoginForm"),
		arrived: "main form",
		house: true,
	},
	{
		name: "sign-up",
		path: "/register",
		hold: file("RegisterForm"),
		arrived: "main form",
		house: true,
	},
	{
		name: "My ads without ads",
		path: "/ads/mine",
		hold: async (page, api) => {
			await signIn(page, api);
			return api.hold(MY_ADS_LIST);
		},
		asks: MY_ADS_LIST,
		arrived: "main h2",
		house: true,
	},
	{
		name: "a story that is gone",
		path: `/news/${GONE}`,
		hold: async (_page, api) => {
			api.set(GONE_STORY, {
				status: 404,
				body: { error: "Not Found" },
			});
			return api.hold(GONE_STORY);
		},
		asks: GONE_STORY,
		arrived: "main h1",
		house: false,
	},
];

function serveShortStory(api: ApiMock): void {
	api.set(`GET /api/article/${STORY}`, {
		status: 200,
		body: { url: "https://news.example/a", title: "A", html: "<p>A</p>" },
	});
}

/** The app's own second tries of a failed request come before the error. */
const RETRIES_MS = 15_000;
const AFTER_CLICK_MS = 700;
const FEED_ANSWER = {
	status: 200,
	body: { items: numberedStories("s"), cursor: null },
};
const ONE_AD = {
	id: "65a1b2c3d4e5f60718293a01",
	name: "Winter banner",
	sizes: ["300x250"],
	adType: "banner",
	geo: [],
	minCpm: null,
	maxCpm: null,
	frequencyPerDay: null,
	active: true,
	creativeId: "c-1",
	createdAt: "2026-12-14T06:27:00.000Z",
	preview: { kind: "none" },
};
const MANY_ADS = [1, 2, 3, 4, 5, 6].map((n) => ({
	...ONE_AD,
	id: `65a1b2c3d4e5f60718293a0${n}`,
}));
/** A short error takes the place of the whole page, and the answer brings a long one. */
const RETRIED = [
	{
		name: "Home",
		path: "/",
		key: FEED,
		ok: FEED_ANSWER,
		arrived: "main article",
	},
	{
		name: "a story",
		path: `/news/${STORY}`,
		key: `GET /api/article/${STORY}`,
		ok: {
			status: 200,
			body: {
				url: "https://news.example/a",
				title: "A",
				html: "<p>A line of the story.</p>".repeat(40),
			},
		},
		arrived: "main article p",
	},
	{
		name: "My ads",
		path: "/ads/mine",
		key: MY_ADS_LIST,
		ok: { status: 200, body: { items: MANY_ADS, limit: 20 } },
		arrived: "main table",
	},
];

/** From the end of the page's last text or button to the lower ad. */
async function gapToLowerAd(page: Page): Promise<number> {
	return page.evaluate((selector) => {
		const content = document.querySelector("main");
		const ad = document.querySelector(selector);
		if (!content || !ad) throw new Error("no page or no lower ad");
		let end = 0;
		const texts = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
		while (texts.nextNode()) {
			if (!texts.currentNode.textContent?.trim()) continue;
			const range = document.createRange();
			range.selectNodeContents(texts.currentNode);
			end = Math.max(end, range.getBoundingClientRect().bottom);
		}
		for (const el of Array.from(content.querySelectorAll("a, button, input"))) {
			end = Math.max(end, el.getBoundingClientRect().bottom);
		}
		return ad.getBoundingClientRect().top - end;
	}, LOWER_AD);
}

/** The footer stands at the end of the page, and never above the bottom of the screen. */
async function expectFooterLast(page: Page, height: number): Promise<void> {
	const ends = await page.evaluate(() => ({
		footer:
			(document.querySelector("footer")?.getBoundingClientRect().bottom ?? 0) +
			window.scrollY,
		page: document.documentElement.scrollHeight,
	}));
	expect(Math.round(ends.footer)).toBe(ends.page);
	expect(ends.page).toBeGreaterThanOrEqual(height);
}

for (const viewport of VIEWPORTS) {
	const { width, height } = viewport;
	test.describe(`the end of a short page at ${width} px`, () => {
		test.use({ viewport });

		for (const { name, path, hold, asks, arrived, house } of PAGES) {
			test(`${name}: nothing jumps, the lower ad is right under the text`, async ({
				page,
				api,
			}) => {
				// A filled slot keeps its height: an empty one folds up, a small move of its own
				api.set("GET /api/bid", ownAdAtAskedSize);
				await trackShifts(page);
				const release = await hold(page, api);
				await page.goto(path);
				// Not the loader of the page's file, which comes first
				if (asks) await expect.poll(() => api.count(asks)).toBe(1);
				await expect(loading(page)).toBeVisible();
				await expect(page.locator(arrived)).toHaveCount(0);

				const hasLowerAd = house || width < SIDEBARS_WIDTH;
				const centred = path === "/login" || path === "/register";
				if (centred && width >= LG_WIDTH) {
					await expect(footer(page)).toBeVisible();
				} else {
					await expect(footer(page)).toBeHidden();
					if (hasLowerAd) await expect(page.locator(LOWER_AD)).toBeHidden();
				}
				if (house) await expect(page.locator("#ad-house-top")).toBeVisible();

				// Waits for a frame too, so the loading state is painted before the page comes
				expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);

				release();
				await expect(page.locator(arrived)).toBeVisible();
				await expect(footer(page)).toBeVisible();
				expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);
				await expectFooterLast(page, height);
				await expect(page.locator(LOWER_AD)).toHaveCount(hasLowerAd ? 1 : 0);
				if (hasLowerAd) {
					await expect(page.locator(LOWER_AD)).toBeVisible();
					expect(await gapToLowerAd(page)).toBeLessThanOrEqual(MAX_GAP_PX);
				}
			});
		}

		test("404: the lower ad is right under the text", async ({ page }) => {
			await trackShifts(page);
			await page.goto("/nothing-here");
			await expect(title(page)).toBeVisible();
			expect(await gapToLowerAd(page)).toBeLessThanOrEqual(MAX_GAP_PX);
			expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);
			await expectFooterLast(page, height);
		});

		test("a short story that comes before the feed: the next stories move nothing", async ({
			page,
			api,
		}) => {
			api.set("GET /api/bid", ownAdAtAskedSize);
			serveShortStory(api);
			api.set(FEED, {
				status: 200,
				body: { items: numberedStories("s"), cursor: null },
			});
			const release = api.hold(FEED);
			await trackShifts(page);
			await page.goto(`/news/${STORY}`);
			await expect(title(page)).toBeVisible();
			await expect(footer(page)).toBeHidden();
			expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);

			release();
			await expect(
				main(page).getByRole("heading", { level: 2 }).first(),
			).toBeVisible();
			await expect(footer(page)).toBeVisible();
			expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);
		});

		test("Home whose feed fails: nothing jumps", async ({ page, api }) => {
			api.set(FEED, { status: 404, body: { error: "Not Found" } });
			const release = api.hold(FEED);
			await trackShifts(page);
			await page.goto("/");
			await expect(page.getByTestId("feed-skeleton-lead")).toBeVisible();
			await expect(footer(page)).toBeHidden();
			expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);
			release();
			await expect(
				main(page).getByRole("button", { name: "Try again" }),
			).toBeVisible();
			expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);
		});

		for (const { name, path, key, ok, arrived } of RETRIED) {
			test(`${name}: «Try again» moves nothing when it works or fails again`, async ({
				page,
				api,
			}) => {
				api.set("GET /api/bid", ownAdAtAskedSize);
				api.set(FEED, FEED_ANSWER);
				if (path === "/ads/mine") await signIn(page, api);
				const fails = { status: 503, body: { error: "Busy" } };
				api.set(key, fails);
				await trackShifts(page);
				await page.goto(path);
				const again = main(page).getByRole("button", { name: "Try again" });
				await expect(again).toBeVisible({ timeout: RETRIES_MS });
				await expect(footer(page)).toBeVisible();

				for (const answer of [fails, ok]) {
					let release = () => {};
					const gate = new Promise<void>((resolve) => {
						release = resolve;
					});
					api.set(key, { ...answer, gate });
					await again.click();
					await expect(footer(page)).toBeHidden();
					// Later than the half a second in which a shift counts as the click's own
					await page.waitForTimeout(AFTER_CLICK_MS);
					release();
					await expect(footer(page)).toBeVisible({ timeout: RETRIES_MS });
				}
				await expect(page.locator(arrived).first()).toBeVisible();
				expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);
			});
		}
	});
}

test.describe("the server is slow to answer", () => {
	test.use({ viewport: VIEWPORTS[0] });

	for (const reducedMotion of ["no-preference", "reduce"] as const) {
		test(`the footer is back after 8 s and Tab reaches it, motion: ${reducedMotion}`, async ({
			page,
			api,
		}) => {
			serveShortStory(api);
			const release = api.hold(`GET /api/article/${STORY}`);
			await page.emulateMedia({ reducedMotion });
			await page.goto(`/news/${STORY}`);
			await expect(loading(page)).toBeVisible();
			// Half of the time has passed and it is still hidden: a delay that is lost shows here
			await page.waitForTimeout(END_IS_BACK_MS / 2);
			await expect(footer(page)).toBeHidden();

			await expect(footer(page)).toBeVisible({
				timeout: END_IS_BACK_MS / 2 + SPARE_MS,
			});
			await expect(page.locator(LOWER_AD)).toBeVisible();
			// Under the screen, so it does not pop up in view
			expect(
				await footer(page).evaluate((el) => el.getBoundingClientRect().top),
			).toBeGreaterThanOrEqual(VIEWPORTS[0].height);
			// The answer is still held
			await expect(loading(page)).toBeVisible();
			await main(page).focus();
			const first = footer(page).getByRole("link").first();
			await expect(async () => {
				await page.keyboard.press("Tab");
				await expect(first).toBeFocused({ timeout: 100 });
			}).toPass({ timeout: SPARE_MS });

			release();
			await expect(title(page)).toBeVisible();
			await expect(footer(page)).toBeVisible();
		});
	}
});

test("My ads after the last ad is deleted: the lower ad is right under the text", async ({
	page,
	api,
}) => {
	let items = [ONE_AD];
	api.set(MY_ADS_LIST, () => ({ status: 200, body: { items, limit: 20 } }));
	api.set(`DELETE /api/adserver/line-items/${ONE_AD.id}`, () => {
		items = [];
		return { status: 204 };
	});
	await page.setViewportSize(VIEWPORTS[2]);
	await signIn(page, api);
	await page.goto("/ads/mine");
	await main(page)
		.getByRole("button", { name: `Delete ad ${ONE_AD.name}` })
		.click();
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "Delete", exact: true })
		.click();

	await expect(page.locator("main h2")).toHaveText("You have no ads yet.");
	await expect(page.getByRole("dialog")).toHaveCount(0);
	expect(await gapToLowerAd(page)).toBeLessThanOrEqual(MAX_GAP_PX);
	await expectFooterLast(page, VIEWPORTS[2].height);
});

test("a footer link pressed on one page leaves the focus on the next page's title", async ({
	page,
}) => {
	await page.setViewportSize(VIEWPORTS[0]);
	const release = await holdChunk(page, "AdDemo");
	await page.goto("/about");
	await expect(title(page)).toBeVisible();
	await footer(page).getByRole("link", { name: "Ad Demo" }).focus();
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/ads\/demo$/);
	await expect(loading(page)).toBeVisible();
	await expect(footer(page)).toBeHidden();

	release();
	await expect(title(page)).toHaveText("Ad Demo");
	await expect(title(page)).toBeFocused();
});

test("the lower ad hidden while a story loads asks for one ad and counts one win", async ({
	page,
	api,
}) => {
	await page.setViewportSize(VIEWPORTS[0]);
	const sent: string[] = [];
	api.set("POST /api/analytics/events", (request) => {
		sent.push(request.postData() ?? "");
		return { status: 204 };
	});
	api.set("GET /api/bid", ownAdAtAskedSize);
	serveShortStory(api);
	const asked = () =>
		api.calls.filter((call) => call.startsWith("GET /api/bid?size=300x250"));
	const release = api.hold(`GET /api/article/${STORY}`);
	await page.goto(`/news/${STORY}`);
	await expect(page.locator(LOWER_AD)).toBeHidden();
	// Asked while it is hidden, so the story's arrival must not ask again
	await expect.poll(() => asked().length, { timeout: AD_WAIT_MS }).toBe(1);

	release();
	await expect(title(page)).toBeVisible();
	await page.locator(LOWER_AD).scrollIntoViewIfNeeded();
	await expect(page.locator(`#${INLINE_SLOT_ID} iframe`)).toBeVisible({
		timeout: AD_WAIT_MS,
	});
	const wins = () =>
		sent
			.flatMap((body): AdEvent[] => JSON.parse(body))
			.filter((e) => e.event === "bidWon" && e.adUnitCode === INLINE_SLOT_ID);
	await expect.poll(() => wins().length, { timeout: AD_WAIT_MS }).toBe(1);
	// Time for a second request or win to come, if there was one
	await page.waitForTimeout(SECOND_WIN_MS);
	expect(wins()).toHaveLength(1);
	expect(asked()).toHaveLength(1);
});
