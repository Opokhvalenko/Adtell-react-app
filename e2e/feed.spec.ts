import { expect, test } from "./fixtures";
import { EMPTY_FEED, FEED, UNICODE_TITLE } from "./mockData";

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
