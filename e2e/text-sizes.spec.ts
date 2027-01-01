import type { Page } from "@playwright/test";
import { statsAnswer } from "../src/test/statsAnswer";
import type { ApiMock } from "./fixtures";
import { expect, STATS_BY_DAY, signIn, test } from "./fixtures";
import {
	EMPTY_FEED,
	numberedStories,
	PNG_1X1,
	STORY_IMAGE_ORIGIN,
} from "./mockData";

/** One size for every page title and one for every section title. */
const TITLE_PHONE = "30px";
const TITLE_WIDE = "36px";
const SECTION = "20px";
const SCREENS = [
	{ width: 375, height: 812, size: TITLE_PHONE },
	{ width: 1440, height: 900, size: TITLE_WIDE },
] as const;
/** Edges are fractions of a pixel. */
const SUBPIXEL = 1;
const BUSY = { status: 429, body: { error: "busy", statusCode: 429 } };

const main = (page: Page) => page.getByRole("main");

const PAGES: {
	path: string;
	title: string;
	/** Titles of sections, not of stories; «some» when their words are not pinned here. */
	sections?: readonly string[] | "some";
	signedIn?: boolean;
	prepare?: (api: ApiMock) => void;
}[] = [
	{ path: "/", title: "Latest news" },
	{
		path: "/",
		title: "Latest news",
		sections: ["Nothing here yet"],
		prepare: (api) =>
			api.set("GET /api/feed", { status: 200, body: EMPTY_FEED }),
	},
	{
		path: "/",
		title: "Couldn’t load the news",
		prepare: (api) => api.set("GET /api/feed", BUSY),
	},
	{
		path: "/news/gone",
		title: "Story unavailable",
		prepare: (api) =>
			api.set("GET /api/article/gone", { status: 404, body: { error: "x" } }),
	},
	{
		path: "/advertise",
		title: "Advertise on AdTell",
		sections: [
			"Audience",
			"Formats",
			"How it works",
			"Ready to run your first ad?",
		],
	},
	{
		path: "/ads/demo",
		title: "Ad Demo",
		sections: ["Auction", "Preview slots", "Google test ad"],
	},
	{ path: "/about", title: "About AdTell" },
	{ path: "/privacy", title: "Privacy", sections: "some" },
	{ path: "/no-such-page", title: "Page not found" },
	{ path: "/login", title: "Sign in" },
	{ path: "/register", title: "Sign up" },
	{
		path: "/stats",
		title: "Statistics",
		signedIn: true,
		prepare: (api) => {
			for (const key of ["GET /api/analytics/stats", STATS_BY_DAY])
				api.set(key, { status: 200, body: statsAnswer([]) });
		},
	},
	{ path: "/ads/create", title: "Create ad", signedIn: true },
	{
		path: "/ads/mine",
		title: "My ads",
		sections: "some",
		signedIn: true,
	},
];

for (const { width, height, size } of SCREENS) {
	test.describe(`titles at ${width} px`, () => {
		test.use({ viewport: { width, height } });
		for (const { path, title, sections, signedIn, prepare } of PAGES) {
			test(`${path} «${title}» ${sections ?? ""}`, async ({ page, api }) => {
				if (signedIn) await signIn(page, api);
				prepare?.(api);
				await page.goto(path);
				const h1 = main(page).getByRole("heading", { level: 1 });
				await expect(h1).toHaveText(title);
				await expect(h1).toHaveCSS("font-size", size);

				const h2 = main(page).getByRole("heading", { level: 2 });
				if (!sections) return;
				if (sections === "some") await expect(h2).not.toHaveCount(0);
				else await expect(h2).toHaveText(sections);
				for (const section of await h2.all()) {
					await expect(section).toHaveCSS("font-size", SECTION);
				}
			});
		}

		test("the screen of a page that could not be shown", async ({ page }) => {
			await page.route("**/assets/About*.js", (route) => route.abort());
			await page.goto("/about");
			const h1 = main(page).getByRole("heading", { level: 1 });
			await expect(h1).toHaveText("Something went wrong");
			await expect(h1).toHaveCSS("font-size", size);
		});
	});
}

for (const [colorScheme, color] of [
	["light", "rgb(75, 47, 214)"],
	["dark", "rgb(201, 190, 255)"],
] as const)
	test(`a link in a story looks as on About, a picture in a link has no line, ${colorScheme}`, async ({
		page,
		api,
	}) => {
		await page.emulateMedia({ colorScheme });
		const src = `${STORY_IMAGE_ORIGIN}/big.png`;
		api.set(`GET ${src}`, {
			status: 200,
			contentType: "image/png",
			body: PNG_1X1,
		});
		api.set("GET /api/article/links", {
			status: 200,
			body: {
				title: "Links",
				html: `<p>Read <a href="https://news.example/a">the report</a> first.</p><p><img src="${src}" alt="A chart"></p>`,
				url: "https://news.example/links",
			},
		});
		await page.goto("/news/links");
		const link = main(page).getByRole("link", { name: "the report" });
		await expect(link).toHaveCSS("text-decoration-line", "underline");
		await expect(link).toHaveCSS("color", color);
		const picture = main(page).locator(".story-picture");
		await expect(picture).toHaveCount(1);
		await expect(picture).toHaveCSS("text-decoration-line", "none");

		await page.goto("/about");
		const about = main(page).getByRole("link").first();
		await expect(about).toHaveCSS("text-decoration-line", "underline");
		await expect(about).toHaveCSS("color", color);
	});

for (const width of [1024, 1279]) {
	test(`at ${width} px the feed ends where the header does`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width, height: 900 });
		api.set("GET /api/feed", {
			status: 200,
			body: { cursor: null, items: numberedStories("s", 3) },
		});
		await page.goto("/");
		const card = main(page).locator("article").first();
		await expect(card).toBeVisible();
		const [cardBox, mainBox] = [
			await card.boundingBox(),
			await main(page).boundingBox(),
		];
		if (!cardBox || !mainBox) throw new Error("no box");
		expect(cardBox.x).toBeCloseTo(mainBox.x, 0);
		// 24 px is the page's gutter on each side
		expect(
			Math.abs(cardBox.x + cardBox.width - (width - 24)),
		).toBeLessThanOrEqual(SUBPIXEL);
	});
}
