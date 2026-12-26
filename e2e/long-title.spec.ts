import type { Locator, Page } from "@playwright/test";
import type { RawFeedResponse } from "../src/types/feed";
import { expect, test } from "./fixtures";

const PHONE_WIDTH = 375;
const PHONE_HEIGHT = 812;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;

/** 45 letters and no space: feed titles come from outside sources, so any word can arrive. */
const LONG_WORD = "Pneumonoultramicroscopicsilicovolcanoconiosis";
const LEAD_ID = "long-1";
const ROW_ID = "long-2";
const LEAD_TITLE = `${LONG_WORD} lead`;
const ROW_TITLE = `${LONG_WORD} row`;
const LEAD_URL = "https://news.example/long-1";

/** Longest allowed part of a host name (RFC 1035): with no dot inside, the browser has nowhere to break it. */
const DNS_LABEL_MAX = 63;
const LONG_HOST = `${"a".repeat(DNS_LABEL_MAX)}.example`;
/** Not in the feed, so the story page takes its URL from the server answer, not from a feed card. */
const LONG_HOST_ID = "long-host";

const LONG_FEED: RawFeedResponse = {
	title: "Hacker News",
	cursor: null,
	items: [
		{
			id: LEAD_ID,
			title: LEAD_TITLE,
			link: LEAD_URL,
			pubDate: "2026-12-08T10:00:00Z",
			content: `<p>${LONG_WORD} in the lead excerpt</p>`,
			image: null,
		},
		{
			id: ROW_ID,
			title: ROW_TITLE,
			link: "https://news.example/long-2",
			pubDate: "2026-12-08T09:00:00Z",
			content: `<p>${LONG_WORD} in the row excerpt</p>`,
			image: null,
		},
	],
};

type Fit = { sideways: number; right: number; clipped: number };

/**
 * How the element sits on a phone: page overflow, its right edge, and how much of its own text
 * it hides (a `line-clamp` title cuts a word off instead of widening the page).
 */
async function fitOf(element: Locator): Promise<Fit> {
	return element.evaluate((el) => ({
		sideways: document.documentElement.scrollWidth - window.innerWidth,
		right: el.getBoundingClientRect().right,
		clipped: el.scrollWidth - el.clientWidth,
	}));
}

async function expectInsideScreen(element: Locator): Promise<void> {
	await expect(element).toBeVisible();
	const fit = await fitOf(element);
	expect(fit.sideways).toBe(0);
	expect(fit.right).toBeLessThanOrEqual(PHONE_WIDTH);
	expect(fit.clipped).toBe(0);
}

async function openOnPhone(page: Page, path: string): Promise<void> {
	await page.setViewportSize({ width: PHONE_WIDTH, height: PHONE_HEIGHT });
	await page.goto(path);
}

test.describe(`a long word in a story title at ${PHONE_WIDTH} px`, () => {
	test("Home: the lead and row titles and excerpts wrap inside the screen", async ({
		page,
		api,
	}) => {
		api.set("GET /api/feed", { status: HTTP_OK, body: LONG_FEED });
		await openOnPhone(page, "/");
		const titles = page.getByRole("main").locator("article h2");
		await expect(titles).toHaveCount(LONG_FEED.items?.length ?? 0);
		for (const title of await titles.all()) await expectInsideScreen(title);
		const excerpts = page
			.getByRole("main")
			.locator("article p", { hasText: LONG_WORD });
		await expect(excerpts).toHaveCount(LONG_FEED.items?.length ?? 0);
		for (const excerpt of await excerpts.all())
			await expectInsideScreen(excerpt);
	});

	test("story page: the title wraps inside the screen", async ({
		page,
		api,
	}) => {
		api.set(`GET /api/article/${LEAD_ID}`, {
			status: HTTP_OK,
			body: {
				url: LEAD_URL,
				title: LEAD_TITLE,
				html: "<p>Body</p>",
			},
		});
		await openOnPhone(page, `/news/${LEAD_ID}`);
		const title = page.getByRole("heading", {
			level: 1,
			name: LEAD_TITLE,
			exact: true,
		});
		await expectInsideScreen(title);
	});

	test("story that failed to load: its title wraps inside the screen", async ({
		page,
		api,
	}) => {
		api.set("GET /api/feed", { status: HTTP_OK, body: LONG_FEED });
		api.set(`GET /api/article/${ROW_ID}`, {
			status: HTTP_NOT_FOUND,
			body: { error: "Not a feed article", statusCode: HTTP_NOT_FOUND },
		});
		await openOnPhone(page, "/");
		await page
			.getByRole("main")
			.getByRole("link", { name: `Read more: ${ROW_TITLE}`, exact: true })
			.click();
		await expect(page).toHaveURL(`/news/${ROW_ID}`);
		const title = page.getByRole("heading", {
			level: 1,
			name: ROW_TITLE,
			exact: true,
		});
		await expectInsideScreen(title);
	});
});

test.describe(`a long source host at ${PHONE_WIDTH} px`, () => {
	test("story page: the source line wraps inside the screen", async ({
		page,
		api,
	}) => {
		api.set(`GET /api/article/${LONG_HOST_ID}`, {
			status: HTTP_OK,
			body: {
				url: `https://${LONG_HOST}/story`,
				title: "A story from a long host",
				html: "<p>Body</p>",
			},
		});
		await openOnPhone(page, `/news/${LONG_HOST_ID}`);
		await expectInsideScreen(
			page.getByRole("main").getByText(LONG_HOST, { exact: true }),
		);
	});
});
