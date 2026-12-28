import type { RawFeedItem } from "../src/types/feed";
import { type ApiMock, expect, test } from "./fixtures";
import { numberedStories, ownAdAtAskedSize } from "./mockData";

const STORY_COUNT = 6;
const WIDTHS = [320, 375, 1440] as const;
const HEIGHT = 800;
/** Longer than any count in the live feed: the widest line a phone can get. */
const CONTENT =
	"<p>Comments URL: https://news.ycombinator.com/item?id=51082059</p><p>Points: 12345</p><p># Comments: 6789</p>";
const LONG_TITLE =
	"A story with a long title that needs more than one line next to its picture on a phone";

const STORIES: RawFeedItem[] = numberedStories("s", STORY_COUNT).map(
	(story, i) => ({
		...story,
		title: i === 2 ? LONG_TITLE : story.title,
		content: CONTENT,
	}),
);

function serveStories(api: ApiMock): void {
	api.set("GET /api/bid", ownAdAtAskedSize);
	api.set("GET /api/feed", {
		status: 200,
		body: { items: STORIES, cursor: null },
	});
	for (const { id, title, link } of STORIES) {
		api.set(`GET /api/article/${id}`, {
			status: 200,
			body: { url: link, title, html: "<p>A paragraph.</p>".repeat(40) },
		});
	}
}

test.describe("story page", () => {
	test.beforeEach(({ api }) => serveStories(api));

	test("a reader goes from story to story, each one from its top", async ({
		page,
	}) => {
		await page.goto("/news/s-4");
		const main = page.getByRole("main");
		const next = main.getByRole("region", { name: "Next stories" });
		await expect(next.getByRole("heading", { level: 3 })).toHaveText([
			"Story number 5",
			"Story number 0",
			"Story number 1",
		]);

		await next.getByRole("link", { name: "Read more: Story number 5" }).click();
		await expect(page).toHaveURL("/news/s-5");
		await expect(
			main.getByRole("heading", { level: 1, name: "Story number 5" }),
		).toBeInViewport();
		expect(await page.evaluate(() => window.scrollY)).toBe(0);
		await expect(next.getByRole("heading", { level: 3 }).first()).toHaveText(
			"Story number 0",
		);
	});

	for (const width of WIDTHS) {
		test(`at ${width} px a feed that answers after the story moves nothing`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: HEIGHT });
			const release = api.hold("GET /api/feed");
			await page.goto("/news/s-1");
			const main = page.getByRole("main");
			const text = main.locator(".prose");
			const original = main.getByRole("link", { name: "Open original" });
			await expect(text).toBeVisible();
			/** From the title down: the ad above the page may still move all of it. */
			const offsets = async () => {
				const title = await main
					.getByRole("heading", { level: 1 })
					.boundingBox();
				const [link, body] = [
					await original.boundingBox(),
					await text.boundingBox(),
				];
				if (!title || !link || !body) throw new Error("no box");
				return [link.y - title.y, body.y - title.y];
			};
			const before = await offsets();

			release();
			await expect(
				main.getByRole("link", { name: "Discussion on Hacker News" }),
			).toBeVisible();
			await expect(
				main.getByRole("region", { name: "Next stories" }),
			).toBeVisible();
			expect(await offsets()).toEqual(before);
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			);
			expect(overflow).toBeLessThanOrEqual(0);
		});
	}

	test.describe("with a finger", () => {
		test.use({ hasTouch: true, isMobile: true });

		test("the discussion link is 44 px high, and the late feed still moves nothing", async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width: 375, height: HEIGHT });
			const release = api.hold("GET /api/feed");
			await page.goto("/news/s-1");
			const line = page.getByTestId("story-line");
			await expect(line).toBeAttached();
			const before = await line.boundingBox();

			release();
			const link = line.getByRole("link", {
				name: "Discussion on Hacker News",
			});
			await expect(link).toBeVisible();
			expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
			expect((await line.boundingBox())?.height).toBe(before?.height);
		});
	});
});
