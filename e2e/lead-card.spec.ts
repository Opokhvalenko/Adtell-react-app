import type { Page } from "@playwright/test";
import type { RawFeedResponse } from "../src/types/feed";
import { expect, readShifts, test, trackShifts } from "./fixtures";
import { numberedStories, PNG_1X1, STORY_IMAGE_ORIGIN } from "./mockData";

const PICTURE_URL = `${STORY_IMAGE_ORIGIN}/lead.png`;
const TITLE = "Lead story with a picture and a headline of a usual length";
/** Longer than any title in the live feed (at most 80 characters there). */
const LONG_TITLE = "A headline with many words in it ".repeat(5).trim();
const LONG_WORD = "Donaudampfschifffahrt".repeat(8);
const LONG_TEXT = `<p>${"A sentence of the story's own text. ".repeat(20)}</p>`;

const HEIGHT = 900;
const ROUNDING_PX = 1;
const MAX_EXCERPT_LINES = 3;
/** The longest line of a text that has the whole card. */
const MAX_LINE_PX = 672;
/**
 * A story without a picture. `inset` is the card's padding and border on one side. The title does
 * not get smaller on a wide screen: the text has the whole card there, not half of it.
 */
const TEXT_ONLY = [
	{ width: 375, inset: 21, titleSize: "24px" },
	{ width: 1024, inset: 25, titleSize: "30px" },
	{ width: 1440, inset: 25, titleSize: "30px" },
] as const;
const MAX_CLS = 0.01;

/**
 * The picture box at each width. `STORY_IMAGE_WIDTH` is chosen for these: a wider box would show
 * the resized picture blurred.
 */
const LAYOUTS = [
	{ width: 375, sideBySide: false, box: 301, ratio: 16 / 9 },
	{ width: 1023, sideBySide: false, box: 718, ratio: 2 },
	{ width: 1024, sideBySide: true, box: 451, ratio: 1.91 },
	{ width: 1279, sideBySide: true, box: 578, ratio: 1.91 },
	{ width: 1440, sideBySide: true, box: 409, ratio: 1.91 },
] as const;

function feedWithLead(
	title: string,
	content: string | null,
	image: string | null = PICTURE_URL,
): RawFeedResponse {
	return {
		cursor: null,
		items: [
			{
				id: "lead",
				title,
				link: "https://news.example/lead",
				pubDate: "2026-12-16T10:00:00Z",
				image,
				content,
			},
			...numberedStories("s", 3),
		],
	};
}

const leadCard = (page: Page) =>
	page.getByRole("main").locator("article").first();

async function boxOf(page: Page, selector: string) {
	const box = await page
		.getByRole("main")
		.locator(selector)
		.first()
		.boundingBox();
	if (!box) throw new Error(`no box: ${selector}`);
	return {
		...box,
		right: box.x + box.width,
		bottom: box.y + box.height,
		middle: box.y + box.height / 2,
	};
}

test.describe("lead story card", () => {
	test.beforeEach(({ api }) => {
		api.set(`GET ${PICTURE_URL}`, {
			status: 200,
			contentType: "image/png",
			body: PNG_1X1,
		});
	});

	for (const { width, sideBySide, box, ratio } of LAYOUTS) {
		test(`at ${width} px the whole picture is ${sideBySide ? "beside" : "above"} the text`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: HEIGHT });
			api.set("GET /api/feed", {
				status: 200,
				body: feedWithLead(TITLE, null),
			});
			await page.goto("/");
			await expect(leadCard(page).getByRole("heading")).toHaveText(TITLE);

			const picture = await boxOf(page, "article img");
			const title = await boxOf(page, "article h2");
			expect(Math.abs(picture.width - box)).toBeLessThanOrEqual(ROUNDING_PX);
			expect(picture.width / picture.height).toBeCloseTo(ratio, 1);
			await expect(leadCard(page).locator("img")).toHaveCSS(
				"object-fit",
				"contain",
			);
			if (sideBySide) {
				expect(title.x).toBeGreaterThan(picture.right);
				// This text is shorter than the picture, so it stands in the middle of its height
				const text = await boxOf(page, "article > :last-child");
				expect(text.height).toBeLessThan(picture.height);
				expect(Math.abs(text.middle - picture.middle)).toBeLessThanOrEqual(
					ROUNDING_PX,
				);
			} else {
				expect(title.y).toBeGreaterThan(picture.bottom);
			}
		});

		for (const [name, content] of [
			["without a text", null],
			["with a text", LONG_TEXT],
		] as const) {
			test(`at ${width} px a story ${name} puts its picture where the skeleton had it`, async ({
				page,
				api,
			}) => {
				await page.setViewportSize({ width, height: HEIGHT });
				api.set("GET /api/feed", {
					status: 200,
					body: feedWithLead(TITLE, content),
				});
				const release = api.hold("GET /api/feed");
				await page.goto("/");
				await expect(page.getByTestId("feed-skeleton-lead")).toBeVisible();
				const shape = async (selector: string) => {
					const card = await boxOf(page, selector);
					const picture = await boxOf(page, `${selector} > :first-child`);
					return {
						left: picture.x - card.x,
						top: picture.y - card.y,
						width: picture.width,
						height: picture.height,
						cardWidth: card.width,
						// The skeleton cannot know about a text: only then is the real card taller
						cardHeight: content === null ? card.height : 0,
					};
				};
				const skeleton = await shape('[data-testid="feed-skeleton-lead"]');

				release();
				await expect(leadCard(page).getByRole("heading")).toHaveText(TITLE);
				const card = await shape("article");
				for (const key of Object.keys(card) as (keyof typeof card)[]) {
					expect(Math.abs(card[key] - skeleton[key]), key).toBeLessThanOrEqual(
						ROUNDING_PX,
					);
				}
			});
		}
	}

	for (const width of [375, 1440]) {
		for (const [name, image] of [
			["with a picture", PICTURE_URL],
			["without a picture", null],
		] as const) {
			test(`at ${width} px a story ${name} arrives without a layout shift`, async ({
				page,
				api,
			}, testInfo) => {
				await trackShifts(page);
				await page.setViewportSize({ width, height: HEIGHT });
				api.set("GET /api/feed", {
					status: 200,
					body: feedWithLead(TITLE, null, image),
				});
				const release = api.hold("GET /api/feed");
				await page.goto("/");
				await expect(page.getByTestId("feed-skeleton-lead")).toBeVisible();
				const skeletonRow = await boxOf(
					page,
					'[data-testid="feed-skeleton-row"]',
				);
				const before = await readShifts(page);

				release();
				await expect(leadCard(page).getByRole("heading")).toHaveText(TITLE);
				const row = await boxOf(page, "article >> nth=1");
				// CLS does not count replaced elements, so how far the list moved is reported too
				testInfo.annotations.push({
					type: "first row moved, px",
					description: String(Math.round(row.y - skeletonRow.y)),
				});
				const shift = (await readShifts(page)) - before;
				testInfo.annotations.push({ type: "CLS", description: String(shift) });
				expect(shift).toBeLessThanOrEqual(MAX_CLS);
			});
		}
	}

	for (const { width, inset, titleSize } of TEXT_ONLY) {
		test(`at ${width} px a story without a picture is only text, as wide as the card`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: HEIGHT });
			api.set("GET /api/feed", {
				status: 200,
				body: feedWithLead(TITLE, LONG_TEXT, null),
			});
			await page.goto("/");
			await expect(leadCard(page).getByRole("heading")).toHaveText(TITLE);

			await expect(
				leadCard(page).getByTestId("story-image-placeholder"),
			).toHaveCount(0);
			const card = await boxOf(page, "article");
			const title = await boxOf(page, "article h2");
			const label = await boxOf(page, "article p");
			await expect(leadCard(page).getByRole("heading")).toHaveCSS(
				"font-size",
				titleSize,
			);
			expect(
				Math.abs(title.width - (card.width - 2 * inset)),
			).toBeLessThanOrEqual(ROUNDING_PX);
			// The text starts at the top edge: no empty place where the picture would be
			expect(Math.abs(label.y - card.y - inset)).toBeLessThanOrEqual(
				ROUNDING_PX,
			);
		});
	}

	for (const width of [375, 768, 1023, 1024, 1279, 1440]) {
		test(`at ${width} px the lines of a text are not too long, and beside or under a picture they fill their place`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: HEIGHT });
			for (const image of [null, PICTURE_URL]) {
				api.set("GET /api/feed", {
					status: 200,
					body: feedWithLead(TITLE, LONG_TEXT, image),
				});
				await page.goto("/");
				await expect(leadCard(page).locator("img")).toHaveCount(image ? 1 : 0);
				const text = await leadCard(page)
					.getByText("A sentence of the story")
					.boundingBox();
				const title = await boxOf(page, "article h2");
				const place = image ? title.width : Math.min(title.width, MAX_LINE_PX);
				expect(Math.abs((text?.width ?? 0) - place)).toBeLessThanOrEqual(
					ROUNDING_PX,
				);
			}
		});
	}

	for (const width of [1024, 1440]) {
		for (const [name, title] of [
			["a long title", LONG_TITLE],
			["one long word", LONG_WORD],
		] as const) {
			test(`at ${width} px ${name} and a long text stay inside the card`, async ({
				page,
				api,
			}) => {
				await page.setViewportSize({ width, height: HEIGHT });
				api.set("GET /api/feed", {
					status: 200,
					body: feedWithLead(title, LONG_TEXT),
				});
				await page.goto("/");
				const excerpt = leadCard(page).getByText("A sentence of the story");
				await expect(excerpt).toBeVisible();

				const card = await boxOf(page, "article");
				const picture = await boxOf(page, "article img");
				const parts: { y: number; height: number }[] = [];
				for (const part of [
					leadCard(page).getByRole("heading"),
					excerpt,
					leadCard(page).getByRole("link"),
				]) {
					const box = await part.boundingBox();
					if (!box) throw new Error("no box");
					expect(box.x).toBeGreaterThan(picture.right);
					expect(box.x + box.width).toBeLessThan(card.right);
					parts.push(box);
				}
				// Each part under the one before it, the last one above the card's edge
				parts.forEach((box, i) => {
					const next = parts[i + 1]?.y ?? card.bottom;
					expect(box.y + box.height).toBeLessThanOrEqual(next);
				});
				const lines = await excerpt.evaluate(
					(el) =>
						el.getBoundingClientRect().height /
						Number.parseFloat(getComputedStyle(el).lineHeight),
				);
				expect(Math.round(lines)).toBe(MAX_EXCERPT_LINES);
				// The text is wide inside its box too: a word may not stick out of it
				const sticksOut = await leadCard(page)
					.getByRole("heading")
					.evaluate((el) => el.scrollWidth > el.clientWidth);
				expect(sticksOut).toBe(false);
				const overflow = await page.evaluate(
					() => document.documentElement.scrollWidth - window.innerWidth,
				);
				expect(overflow).toBeLessThanOrEqual(0);
			});
		}
	}
});
