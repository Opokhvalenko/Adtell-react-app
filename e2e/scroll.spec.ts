import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { numberedStories, ownAdAtAskedSize } from "./mockData";

const STORY_COUNT = 20;
/** Far down the feed, so its position is not one a short page could have. */
const OPENED = 18;
/** More than one screen, so «at the top» and «at the same place» cannot be mixed up. */
const MIN_SCROLL = 1000;
const ROUNDING_PX = 1;
const SCROLL_KEY = "react-router-scroll-positions";
/** The story page's own file: held back, the page opens while its code is still loading. */
const STORY_CHUNK = /\/assets\/ArticlePage-[^/]+\.js$/;

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

const storyLink = (page: Page) =>
	page
		.getByRole("main")
		.getByRole("link", { name: `Read more: Story number ${OPENED}` });

const storyTitle = (page: Page) =>
	page.getByRole("heading", {
		level: 1,
		name: `Story number ${OPENED}`,
		exact: true,
	});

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

async function expectBackAt(page: Page, place: number): Promise<void> {
	await page.goBack();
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
			api.set(`GET /api/article/s-${OPENED}`, {
				status: 200,
				body: {
					url: `https://news.example/s-${OPENED}`,
					title: `Story number ${OPENED}`,
					html: "<p>A paragraph of the story.</p>".repeat(60),
				},
			});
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
			const place = await openLateStory(page);
			await expect.poll(() => asked).toBe(true);
			release();
			await expect(storyTitle(page)).toBeInViewport();
			expect(await scrollY(page)).toBe(0);

			await expectBackAt(page, place);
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
