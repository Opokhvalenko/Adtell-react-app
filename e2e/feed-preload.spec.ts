import { expect, test } from "./fixtures";
import { FEED, FEED_CHUNK, FULL_COUNT } from "./mockData";

/**
 * Production's `Cache-Control` on `/api/feed`. Playwright routing turns the HTTP cache off, so
 * whether a browser reuses a `no-store` preload is decided on the preview, not here.
 */
const PROD_FEED_CACHE = "no-store, no-cache, must-revalidate, proxy-revalidate";

const FEED_REQUEST = "GET /api/feed";

test.describe("feed preload", () => {
	test("Home starts the feed before its code and asks for it once", async ({
		page,
		api,
	}) => {
		api.set(FEED_REQUEST, {
			status: 200,
			body: FEED,
			headers: { "cache-control": PROD_FEED_CACHE },
		});
		let chunkHeld = false;
		let releaseChunk = () => {};
		const chunkGate = new Promise<void>((resolve) => {
			releaseChunk = resolve;
		});
		await page.route(FEED_CHUNK, async (route) => {
			chunkHeld = true;
			await chunkGate;
			await route.fallback();
		});

		await page.goto("/");
		// Without this the app's own fetch could make the count below and prove nothing
		await expect.poll(() => chunkHeld).toBe(true);
		// The feed's code has not arrived, so only the page's own headers can have asked
		await expect.poll(() => api.count(FEED_REQUEST)).toBe(1);

		releaseChunk();
		await expect(page.getByRole("main").getByText(FULL_COUNT)).toBeVisible();
		// The app took the preloaded answer instead of asking again
		expect(api.count(FEED_REQUEST)).toBe(1);
	});

	test("a page without the feed does not ask for it", async ({ page, api }) => {
		await page.goto("/advertise");
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
		expect(api.count(FEED_REQUEST)).toBe(0);
	});
});
