import type { Locator } from "@playwright/test";
import type { RawFeedItem } from "../src/types/feed";
import { expect, test } from "./fixtures";
import { numberedStories } from "./mockData";

const WIDTH = 320;
const HEIGHT = 812;
const STORY_COUNT = 4;
const COUNTS = [
	/** Short enough for the link to stay beside the counts. */
	{ points: 164, comments: 32, beside: true },
	/** Too long for that: the link goes below the counts, whole. */
	{ points: 12345, comments: 6789, beside: false },
] as const;

/** How the line with the counts and «Read more» sits in its story. */
async function lineOf(link: Locator) {
	return link.evaluate((el) => {
		const line = el.parentElement;
		const card = el.closest("article");
		const icon = el.querySelector("svg");
		if (!line || !card || !icon) throw new Error("not a story link");
		const words = document.createRange();
		words.selectNode(el.childNodes[0]);
		const right = (box: Element) => box.getBoundingClientRect().right;
		const middle = ({ top, height }: DOMRect) => top + height / 2;
		return {
			textLines: words.getClientRects().length,
			arrowOffset: Math.abs(
				middle(icon.getBoundingClientRect()) -
					middle(words.getBoundingClientRect()),
			),
			besideCounts:
				line.children[0].getBoundingClientRect().bottom >
				el.getBoundingClientRect().top,
			pastLine: Math.max(...Array.from(line.children, right)) - right(line),
			pastCard: right(line) - right(card),
			sideways: document.documentElement.scrollWidth - window.innerWidth,
		};
	});
}

for (const { points, comments, beside } of COUNTS) {
	test.describe(`stories with ${points} points and ${comments} comments`, () => {
		test.beforeEach(({ api }) => {
			const items: RawFeedItem[] = numberedStories("big", STORY_COUNT).map(
				(story) => ({
					...story,
					content: `<p>Points: ${points}</p><p># Comments: ${comments}</p>`,
				}),
			);
			api.set("GET /api/feed", { status: 200, body: { items, cursor: null } });
			api.set("GET /api/article/big-0", {
				status: 200,
				body: {
					url: "https://news.example/big-0",
					title: "Story number 0",
					html: "<p>Body</p>",
				},
			});
		});

		for (const [path, count] of [
			["/", STORY_COUNT],
			["/news/big-0", STORY_COUNT - 1],
		] as const) {
			test(`${path} at ${WIDTH} px: «Read more» is one line inside the card`, async ({
				page,
			}) => {
				await page.setViewportSize({ width: WIDTH, height: HEIGHT });
				await page.goto(path);
				const main = page.getByRole("main");
				const links = main.getByRole("link", { name: /^Read more: / });
				await expect(links).toHaveCount(count);
				await expect(main.getByText(String(points)).first()).toBeVisible();
				// The fallback font has other widths
				await page.evaluate(() => document.fonts.ready);
				for (const link of await links.all()) {
					const line = await lineOf(link);
					expect(line.textLines).toBe(1);
					expect(line.arrowOffset).toBeLessThanOrEqual(1);
					if (beside) expect(line.besideCounts).toBe(true);
					expect(line.pastLine).toBeLessThanOrEqual(0);
					expect(line.pastCard).toBeLessThanOrEqual(0);
					expect(line.sideways).toBeLessThanOrEqual(0);
				}
			});
		}
	});
}
