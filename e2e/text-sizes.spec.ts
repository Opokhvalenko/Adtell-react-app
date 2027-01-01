import type { Page } from "@playwright/test";
import { statsAnswer } from "../src/test/statsAnswer";
import type { ApiMock } from "./fixtures";
import { expect, STATS_BY_DAY, signIn, test } from "./fixtures";
import { numberedStories, PNG_1X1, STORY_IMAGE_ORIGIN } from "./mockData";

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
			test(`${path} «${title}»`, async ({ page, api }) => {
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
	});
}

test("a link in a story is underlined before the pointer comes, a picture in a link has no line", async ({
	page,
	api,
}) => {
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
	await expect(main(page).getByRole("link", { name: "the report" })).toHaveCSS(
		"text-decoration-line",
		"underline",
	);
	const picture = main(page).locator(".story-picture");
	await expect(picture).toHaveCount(1);
	await expect(picture).toHaveCSS("text-decoration-line", "none");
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

test("after a wrong password the message is on the screen of a small phone", async ({
	page,
	api,
}) => {
	await page.setViewportSize({ width: 375, height: 667 });
	api.set("POST /api/auth/login", {
		status: 401,
		body: { error: "Invalid credentials", statusCode: 401 },
	});
	await page.goto("/login");
	await main(page).getByLabel("Email").fill("someone@example.com");
	await main(page)
		.getByLabel("Password", { exact: true })
		.fill("wrong-password");
	await main(page)
		.getByRole("button", { name: "Sign in", exact: true })
		.click();
	await expect(main(page).getByRole("alert").first()).toBeInViewport({
		ratio: 1,
	});
});
