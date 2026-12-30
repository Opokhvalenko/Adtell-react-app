import type { Page } from "@playwright/test";
import { type ApiMock, expect, test } from "./fixtures";
import { numberedStories, ownAdAtAskedSize } from "./mockData";

const STORY_COUNT = 20;
/** Far down the feed, so a jump to the top would show. */
const OPENED = 18;
const STORY = `Story number ${OPENED}`;
const ROUNDING_PX = 1;
/** Longer than a loaded feed counts as fresh (60 s). */
const LATER_MS = 70_000;
const FEED_API = "GET /api/feed";
const FAILED_LINE =
	"Could not refresh the news. These stories may be out of date.";
const LOADED = {
	status: 200,
	body: { items: numberedStories("s", STORY_COUNT), cursor: null },
};

const main = (page: Page) => page.getByRole("main");
const storyLink = (page: Page) =>
	main(page).getByRole("link", { name: `Read more: ${STORY}` });
const failedLine = (page: Page) =>
	main(page).getByText(FAILED_LINE, { exact: true });
const retryButton = (page: Page) =>
	main(page).getByRole("button", { name: "Try again", exact: true });
const placeOnScreen = async (page: Page) =>
	(await storyLink(page).boundingBox())?.y ?? Number.NaN;

/** The loaded feed, with an ad in every slot and the late story ready to open. */
async function openFeed(page: Page, api: ApiMock): Promise<void> {
	// Filled slots keep their height; an empty one folds up and would move the stories
	api.set("GET /api/bid", ownAdAtAskedSize);
	api.set(FEED_API, LOADED);
	api.set(`GET /api/article/s-${OPENED}`, {
		status: 200,
		body: {
			url: `https://news.example/s-${OPENED}`,
			title: STORY,
			html: "<p>A paragraph of the story.</p>".repeat(60),
		},
	});
	await page.goto("/");
	await expect(storyLink(page)).toBeAttached();
}

/** The loaded feed is too old to count as fresh, and the news server is down. */
async function startFailing(page: Page, api: ApiMock): Promise<void> {
	await page.clock.setSystemTime(Date.now() + LATER_MS);
	api.set(FEED_API, { status: 503, body: { error: "unavailable" } });
}

/** Opens the late story from the feed; returns its place on the screen before that. */
async function openStory(page: Page): Promise<number> {
	await storyLink(page).scrollIntoViewIfNeeded();
	const place = await placeOnScreen(page);
	await storyLink(page).click();
	await expect(
		page.getByRole("heading", { level: 1, name: STORY, exact: true }),
	).toBeInViewport();
	return place;
}

/** Reads a late story for over a minute and goes back, while the news server is down. */
async function comeBackToFailedRefresh(
	page: Page,
	api: ApiMock,
): Promise<number> {
	const place = await openStory(page);
	await startFailing(page, api);
	await page.goBack();
	await expect(failedLine(page)).toBeAttached();
	return place;
}

for (const viewport of [
	{ width: 375, height: 740 },
	{ width: 1440, height: 900 },
]) {
	test.describe(`a failed refresh of the feed at ${viewport.width} px`, () => {
		test.use({ viewport });

		test.beforeEach(async ({ api, page }) => {
			await openFeed(page, api);
		});

		test("the stories stay, and the one on screen does not move", async ({
			page,
			api,
		}) => {
			const place = await comeBackToFailedRefresh(page, api);

			await expect(main(page).getByRole("article")).toHaveCount(STORY_COUNT);
			await expect(storyLink(page)).toBeInViewport();
			expect(Math.abs((await placeOnScreen(page)) - place)).toBeLessThanOrEqual(
				ROUNDING_PX,
			);
		});

		test("the feed was old before the story opened: the story page leaves it alone, and the place is kept", async ({
			page,
			api,
		}) => {
			await startFailing(page, api);
			api.calls.length = 0;
			const place = await openStory(page);
			expect(api.calls).not.toContain(FEED_API);
			await page.goBack();
			await expect(failedLine(page)).toBeAttached();

			expect(Math.abs((await placeOnScreen(page)) - place)).toBeLessThanOrEqual(
				ROUNDING_PX,
			);
		});

		test("the line was there before the story opened: the place is kept", async ({
			page,
			api,
		}) => {
			await comeBackToFailedRefresh(page, api);
			const place = await openStory(page);
			await page.goBack();
			await expect(failedLine(page)).toBeAttached();

			expect(Math.abs((await placeOnScreen(page)) - place)).toBeLessThanOrEqual(
				ROUNDING_PX,
			);
		});

		test("a refresh still running when another story opens fails there: the place is kept", async ({
			page,
			api,
		}) => {
			await openStory(page);
			await startFailing(page, api);
			const release = api.hold(FEED_API);
			await page.goBack();
			const place = await openStory(page);
			const failed = page.waitForResponse((r) => r.url().endsWith("/api/feed"));
			release();
			await failed;
			await page.goBack();
			await expect(failedLine(page)).toBeAttached();

			expect(Math.abs((await placeOnScreen(page)) - place)).toBeLessThanOrEqual(
				ROUNDING_PX,
			);
		});

		test("Try again: the button stays in place while it runs; a reader who scrolled on is not moved", async ({
			page,
			api,
		}) => {
			await comeBackToFailedRefresh(page, api);
			await retryButton(page).scrollIntoViewIfNeeded();
			const button = await retryButton(page).boundingBox();
			api.set(FEED_API, LOADED);
			const release = api.hold(FEED_API);
			await retryButton(page).click();
			await expect(main(page).getByRole("alert")).toHaveText("Trying again…");
			expect(await retryButton(page).boundingBox()).toEqual(button);

			await storyLink(page).scrollIntoViewIfNeeded();
			const place = await placeOnScreen(page);
			release();
			await expect(retryButton(page)).toHaveCount(0);
			await expect(
				main(page).getByRole("heading", { level: 1, name: "Latest news" }),
			).toBeFocused();
			expect(Math.abs((await placeOnScreen(page)) - place)).toBeLessThanOrEqual(
				ROUNDING_PX,
			);
		});
	});
}

for (const width of [320, 640]) {
	test(`with no network the line says so, and the button stays in place (${width} px)`, async ({
		page,
		api,
		context,
	}) => {
		await page.setViewportSize({ width, height: 740 });
		await openFeed(page, api);
		await comeBackToFailedRefresh(page, api);
		await retryButton(page).scrollIntoViewIfNeeded();
		const button = await retryButton(page).boundingBox();
		await context.setOffline(true);
		await retryButton(page).click();
		await expect(main(page).getByRole("alert")).toHaveText(
			"You are offline. The news refreshes when the connection is back.",
		);
		expect(await retryButton(page).boundingBox()).toEqual(button);
	});
}

/** The feed is refreshed on the way back, and a new story comes on top. */
for (const { opened, place } of [
	{ opened: 0, place: "the top story becomes a row" },
	{ opened: 5, place: "a row moves below the ad" },
]) {
	test(`a good refresh after «Back to feed», ${place}: the keyboard is still on the story that was read`, async ({
		page,
		api,
	}) => {
		const old = numberedStories("s", STORY_COUNT);
		const name = `Story number ${opened}`;
		const link = main(page).getByRole("link", {
			name: `Read more: ${name}`,
			exact: true,
		});
		api.set("GET /api/bid", ownAdAtAskedSize);
		api.set(FEED_API, LOADED);
		api.set(`GET /api/article/s-${opened}`, {
			status: 200,
			body: {
				url: "https://news.example/s",
				title: name,
				html: "<p>Text.</p>",
			},
		});
		await page.goto("/");
		await link.press("Enter");
		await expect(
			main(page).getByRole("heading", { level: 1, name, exact: true }),
		).toBeFocused();

		await page.clock.setSystemTime(Date.now() + LATER_MS);
		const fresh = { ...old[0], id: "fresh", title: "Fresh story" };
		api.set(FEED_API, {
			status: 200,
			body: { items: [fresh, ...old], cursor: null },
		});
		const release = api.hold(FEED_API);
		await main(page)
			.getByRole("link", { name: "Back to feed", exact: true })
			.first()
			.press("Enter");
		await expect(link).toBeFocused();
		release();
		await expect(
			main(page).getByRole("link", { name: "Read more: Fresh story" }),
		).toBeAttached();
		await expect(link).toBeFocused();
	});
}
