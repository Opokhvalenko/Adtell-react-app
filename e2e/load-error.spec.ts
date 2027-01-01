import type { Locator, Page } from "@playwright/test";
import { statsAnswer } from "../src/test/statsAnswer";
import type { ApiMock } from "./fixtures";
import { expect, STATS_BY_DAY, signIn, test } from "./fixtures";
import { UNICODE_TITLE } from "./mockData";

/** Not repeated by itself, so the error shows at once. */
const BUSY = { status: 429, body: { error: "busy", statusCode: 429 } };
const ME = "GET /api/auth/me";
const MY_ADS = "GET /api/adserver/line-items";
const STATS = "GET /api/analytics/stats";
const STORY = "GET /api/article/busy-1";
const SIZES = [
	{ width: 320, height: 640 },
	{ width: 375, height: 740 },
	{ width: 1440, height: 900 },
];
/** Edges are fractions of a pixel. */
const SUBPIXEL = 1;

const main = (page: Page) => page.getByRole("main");
const region = (name: string) => (page: Page) =>
	page.getByRole("region", { name });

const ERRORS: {
	name: string;
	path: string;
	title: string;
	/** What the retry asks. */
	request: string;
	scope: (page: Page) => Locator;
	prepare: (api: ApiMock) => void;
	guest?: boolean;
}[] = [
	{
		name: "Home",
		path: "/",
		title: "Couldn’t load the news",
		request: "GET /api/feed",
		scope: main,
		prepare: (api) => api.set("GET /api/feed", BUSY),
		guest: true,
	},
	{
		name: "a story",
		path: "/news/busy-1",
		title: "Story unavailable",
		request: STORY,
		scope: main,
		// The longest reason of a story
		prepare: (api) => api.set(STORY, { status: 502, body: {} }),
		guest: true,
	},
	{
		name: "My ads",
		path: "/ads/mine",
		title: "Couldn’t load your ads",
		request: MY_ADS,
		scope: main,
		prepare: (api) => api.set(MY_ADS, BUSY),
	},
	{
		name: "the Stats rows",
		path: "/stats",
		title: "Couldn’t load the statistics",
		request: STATS,
		scope: region("Statistics table"),
		prepare: (api) => api.set(STATS, BUSY),
	},
	{
		name: "the Stats chart",
		path: "/stats",
		title: "Couldn’t load the chart",
		request: STATS_BY_DAY,
		scope: region("Day by day"),
		prepare: (api) => api.set(STATS_BY_DAY, BUSY),
	},
	{
		name: "a session the server could not check",
		path: "/stats",
		title: "Server unavailable",
		request: ME,
		scope: main,
		prepare: (api) => api.set(ME, { status: 503, body: {} }),
	},
];

async function box(part: Locator) {
	const found = await part.boundingBox();
	if (!found) throw new Error("no box");
	return found;
}

for (const size of SIZES) {
	for (const error of ERRORS) {
		test(`at ${size.width} px ${error.name}: title, reason and button on the left, and the button stays while it tries again`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			if (!error.guest) await signIn(page, api);
			api.set(STATS, { status: 200, body: statsAnswer([]) });
			error.prepare(api);
			await page.goto(error.path);

			const scope = error.scope(page);
			const title = scope.getByRole("heading", {
				name: error.title,
				exact: true,
			});
			const reason = scope.getByRole("alert");
			const button = scope.getByRole("button", {
				name: "Try again",
				exact: true,
			});
			await expect(title).toBeVisible();
			await expect(button).toBeVisible();
			for (const part of [title, reason])
				await expect(part).toHaveCSS("text-align", "start");

			// Focus scrolls to the button, so the places are read after it
			await button.focus();
			const [top, line, action] = [
				await box(title),
				await box(reason),
				await box(button),
			];
			for (const part of [line, action])
				expect(Math.abs(part.x - top.x)).toBeLessThanOrEqual(SUBPIXEL);
			expect(line.y).toBeGreaterThanOrEqual(top.y + top.height);
			expect(action.y).toBeGreaterThanOrEqual(line.y + line.height);
			expect(
				await page.evaluate(
					() =>
						document.documentElement.scrollWidth -
						document.documentElement.clientWidth,
				),
			).toBeLessThanOrEqual(0);

			const release = api.hold(error.request);
			await page.keyboard.press("Enter");
			await expect(reason).toContainText("Trying again…");
			await expect(button).toBeFocused();
			expect(await box(button)).toEqual(action);
			release();
		});
	}
}

test("a story opened from Home: «Try again» and «Open original» stand level", async ({
	page,
	api,
}) => {
	api.set("GET /api/article/e2e-2", { status: 502, body: {} });
	await page.goto("/");
	await main(page).getByRole("link", { name: UNICODE_TITLE }).first().click();
	const again = await box(
		main(page).getByRole("button", { name: "Try again", exact: true }),
	);
	const original = await box(
		main(page).getByRole("link", { name: "Open original" }),
	);
	expect(original.y).toBe(again.y);
	expect(original.height).toBe(again.height);
});
