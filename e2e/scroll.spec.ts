import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { numberedStories, ownAdAtAskedSize } from "./mockData";

const STORY_COUNT = 20;
/** Far down the feed, so its position is not one a short page could have. */
const OPENED = 18;
/** Offered under the opened one, in «Next stories». */
const NEXT = 19;
/** More than one screen, so «at the top» and «at the same place» cannot be mixed up. */
const MIN_SCROLL = 1000;
const ROUNDING_PX = 1;
/** Between the two presses of a person's double click. */
const DOUBLE_CLICK_PAUSE_MS = 300;
/** Longer than a story takes to open here, to see that none does. */
const STORY_WOULD_OPEN_MS = 500;
const SCROLL_KEY = "react-router-scroll-positions";
/** The story page's own file: held back, the page opens while its code is still loading. */
const STORY_CHUNK = /\/assets\/ArticlePage-[^/]+\.js$/;

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

const storyLink = (page: Page) =>
	page
		.getByRole("main")
		.getByRole("link", { name: `Read more: Story number ${OPENED}` });

const storyTitle = (page: Page, number = OPENED) =>
	page.getByRole("heading", {
		level: 1,
		name: `Story number ${number}`,
		exact: true,
	});

/** The one at the top; a story with others after it has a second one at its end. */
const backToFeed = (page: Page) =>
	page
		.getByRole("main")
		.getByRole("link", { name: "Back to feed", exact: true })
		.first();

/** Where the story stands on the screen: what the reader sees, whatever changed above it. */
const placeOnScreen = async (page: Page) =>
	Math.round((await storyLink(page).boundingBox())?.y ?? Number.NaN);

/** Home scrolled to a late story; gives the place it was opened from. */
async function openLateStory(page: Page): Promise<number> {
	await storyLink(page).scrollIntoViewIfNeeded();
	expect(await scrollY(page)).toBeGreaterThan(MIN_SCROLL);
	const place = await placeOnScreen(page);
	await storyLink(page).click();
	return place;
}

/** Holds the story page's code back; gives what lets it through and whether it was asked for. */
async function holdStoryCode(page: Page) {
	let release: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	let asked = false;
	await page.route(STORY_CHUNK, async (route) => {
		asked = true;
		await gate;
		await route.fallback();
	});
	return { release, wasAsked: () => asked };
}

/**
 * Presses of the mouse in the middle of `target`, `ms` after the first one by the event's own time,
 * so a slow computer does not turn a double click into two single ones.
 */
async function presses(page: Page, target: Locator) {
	const box = await target.boundingBox();
	if (!box) throw new Error("Nothing to press");
	const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	const browser = await page.context().newCDPSession(page);
	const start = Date.now();
	return async (ms: number, clickCount: number) => {
		for (const type of ["mousePressed", "mouseReleased"] as const) {
			await browser.send("Input.dispatchMouseEvent", {
				...point,
				type,
				button: "left",
				clickCount,
				timestamp: (start + ms) / 1000,
			});
		}
	};
}

async function expectBackAt(
	page: Page,
	place: number,
	goBack: () => Promise<unknown> = () => page.goBack(),
): Promise<void> {
	await goBack();
	await expect(page).toHaveURL("/");
	await expect(storyLink(page)).toBeInViewport();
	await expect
		.poll(async () => Math.abs((await placeOnScreen(page)) - place))
		.toBeLessThanOrEqual(ROUNDING_PX);
}

for (const viewport of [
	{ width: 375, height: 740 },
	{ width: 1440, height: 900 },
]) {
	test.describe(`scroll position at ${viewport.width} px`, () => {
		test.use({ viewport });

		test.beforeEach(async ({ api, page }) => {
			// Filled slots keep their height; an empty one folds up and would move the stories
			api.set("GET /api/bid", ownAdAtAskedSize);
			api.set("GET /api/feed", {
				status: 200,
				body: { items: numberedStories("s", STORY_COUNT), cursor: null },
			});
			for (const number of [OPENED, NEXT]) {
				api.set(`GET /api/article/s-${number}`, {
					status: 200,
					body: {
						url: `https://news.example/s-${number}`,
						title: `Story number ${number}`,
						html: "<p>A paragraph of the story.</p>".repeat(60),
					},
				});
			}
			await page.goto("/");
		});

		test("a story opens at its top, and Back returns to the same place", async ({
			page,
		}) => {
			const place = await openLateStory(page);
			await expect(storyTitle(page)).toBeInViewport();
			expect(await scrollY(page)).toBe(0);
			await expect(page).toHaveTitle(`Story number ${OPENED} · AdTell`);

			await expectBackAt(page, place);
		});

		test("the same when the story page's code is still loading", async ({
			page,
		}) => {
			const code = await holdStoryCode(page);
			const place = await openLateStory(page);
			await expect.poll(code.wasAsked).toBe(true);
			code.release();
			await expect(storyTitle(page)).toBeInViewport();
			expect(await scrollY(page)).toBe(0);

			await expectBackAt(page, place);
		});

		test("«Back to feed» returns to the same place, with focus on the story", async ({
			page,
		}) => {
			const place = await openLateStory(page);
			await expect(storyTitle(page)).toBeInViewport();
			await expectBackAt(page, place, () => backToFeed(page).click());
			await expect(storyLink(page)).toBeFocused();
		});

		test("so it does from a story opened under another one", async ({
			page,
		}) => {
			const place = await openLateStory(page);
			await page
				.getByRole("region", { name: "Next stories" })
				.getByRole("link", { name: `Read more: Story number ${NEXT}` })
				.click();
			await expect(storyTitle(page, NEXT)).toBeInViewport();
			await expectBackAt(page, place, () => backToFeed(page).click());
		});

		test("so it does when the story was pressed twice while its code was loading", async ({
			page,
		}) => {
			const code = await holdStoryCode(page);
			const place = await openLateStory(page);
			await expect.poll(code.wasAsked).toBe(true);
			await storyLink(page).click();
			code.release();
			await expect(storyTitle(page)).toBeInViewport();
			await expectBackAt(page, place, () => backToFeed(page).click());
		});

		test("to the feed also when its width changed between those two presses", async ({
			page,
		}) => {
			const code = await holdStoryCode(page);
			await openLateStory(page);
			await expect.poll(code.wasAsked).toBe(true);
			// Another set of ads, so the feed is drawn again
			await page.setViewportSize({
				width: viewport.width === 375 ? 1440 : 375,
				height: viewport.height,
			});
			await storyLink(page).click();
			code.release();
			await expect(storyTitle(page)).toBeInViewport();
			await backToFeed(page).click();
			await expect(page).toHaveURL("/");
			await expect(storyLink(page)).toBeInViewport();
		});

		test("a double click on «Back to feed» does not go past the feed", async ({
			page,
		}) => {
			await page.goto("/about");
			await page.getByRole("banner").getByRole("link").first().click();
			await expect(page).toHaveURL("/");
			const place = await openLateStory(page);
			await expect(storyTitle(page)).toBeInViewport();
			await expectBackAt(page, place, () => backToFeed(page).dblclick());
		});

		test("nor does it open the story that comes under the pointer", async ({
			page,
		}) => {
			const place = await openLateStory(page);
			await expect(storyTitle(page)).toBeInViewport();
			const pressAt = await presses(page, backToFeed(page));
			await pressAt(0, 1);
			await storyLink(page).waitFor();
			// The feed is already there
			await pressAt(DOUBLE_CLICK_PAUSE_MS, 2);
			await expectBackAt(page, place, () =>
				page.waitForTimeout(STORY_WOULD_OPEN_MS),
			);
			await expect(storyLink(page)).toBeFocused();
		});

		test("an address typed on a scrolled page opens at its top", async ({
			page,
		}) => {
			await storyLink(page).scrollIntoViewIfNeeded();
			expect(await scrollY(page)).toBeGreaterThan(MIN_SCROLL);

			await page.goto("/about");
			await expect(
				page.getByRole("heading", { level: 1, name: "About AdTell" }),
			).toBeInViewport();
			expect(await scrollY(page)).toBe(0);
		});
	});
}

test.describe("«Back to feed» as a link", () => {
	test.beforeEach(async ({ api, page }) => {
		api.set("GET /api/feed", {
			status: 200,
			body: { items: numberedStories("s", STORY_COUNT), cursor: null },
		});
		api.set(`GET /api/article/s-${OPENED}`, {
			status: 200,
			body: { title: `Story number ${OPENED}`, html: "<p>The text.</p>" },
		});
		await page.goto(`/news/s-${OPENED}`);
		await expect(storyTitle(page)).toBeVisible();
	});

	test("a story opened by its address: to the top of the feed", async ({
		page,
	}) => {
		await backToFeed(page).click();
		await expect(page).toHaveURL("/");
		await expect(storyLink(page)).toBeAttached();
		expect(await scrollY(page)).toBe(0);
	});

	test("after a reload of a story opened from the feed: to the feed", async ({
		page,
	}) => {
		await page.goto("/");
		await storyLink(page).click();
		await expect(storyTitle(page)).toBeVisible();
		await page.reload();
		await backToFeed(page).click();
		await expect(page).toHaveURL("/");
		await expect(storyLink(page)).toBeAttached();
	});

	test("with Ctrl or Cmd it opens the feed in a new tab, and the story stays", async ({
		page,
		context,
	}) => {
		await page.goto("/");
		await storyLink(page).click();
		await expect(storyTitle(page)).toBeVisible();
		const opened = context.waitForEvent("page");
		await backToFeed(page).click({ modifiers: ["ControlOrMeta"] });
		await expect(await opened).toHaveURL("/");
		await expect(page).toHaveURL(`/news/s-${OPENED}`);
	});
});

test("the positions are kept under the key the Privacy page names", async ({
	page,
}) => {
	await page.goto("/");
	await expect(
		page.getByRole("heading", { level: 1, name: "Latest news" }),
	).toBeVisible();
	// They are written when the page is left
	await page.goto("/privacy");
	expect(
		await page.evaluate((key) => sessionStorage.getItem(key), SCROLL_KEY),
	).not.toBeNull();
	await expect(
		page.getByRole("main").getByText(SCROLL_KEY, { exact: true }),
	).toBeVisible();
});
