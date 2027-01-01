import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./fixtures";
import { numberedStories, ownAdAtAskedSize } from "./mockData";

const PHONE = { width: 375, height: 740 };
const FEED_TITLE = "Latest news";
/** Far down the feed, so a focus that scrolls would show. */
const OPENED = 18;
const STORY = `Story number ${OPENED}`;
/** The story page's own file: held back, the title comes well after the address. */
const STORY_CHUNK = /\/assets\/ArticlePage-[^/]+\.js$/;

const main = (page: Page) => page.getByRole("main");
const title = (page: Page, name: string) =>
	main(page).getByRole("heading", { level: 1, name, exact: true });
const storyLink = (page: Page) =>
	main(page).getByRole("link", { name: `Read more: ${STORY}` });

/** By keyboard, as a screen reader user opens a link. */
async function openFromHeader(page: Page, name: string): Promise<void> {
	await page
		.getByRole("banner")
		.getByRole("link", { name, exact: true })
		.focus();
	await page.keyboard.press("Enter");
}

async function openStory(page: Page): Promise<void> {
	await storyLink(page).focus();
	await page.keyboard.press("Enter");
}

test.beforeEach(({ api }) => {
	// Filled slots keep their height; an empty one folds up and would move the stories
	api.set("GET /api/bid", ownAdAtAskedSize);
	api.set("GET /api/feed", {
		status: 200,
		body: { items: numberedStories("s", 20), cursor: null },
	});
	api.set(`GET /api/article/s-${OPENED}`, {
		status: 200,
		body: {
			url: `https://news.example/s-${OPENED}`,
			title: STORY,
			html: "<p>A paragraph of the story.</p>".repeat(60),
		},
	});
});

test("the first page leaves focus at the top: Tab reaches «Skip to content»", async ({
	page,
}) => {
	await page.goto("/");
	await expect(storyLink(page)).toBeAttached();
	await page.keyboard.press("Tab");
	await expect(
		page.getByRole("link", { name: "Skip to content" }),
	).toBeFocused();
});

test("a guest's page change puts focus on the new page's title", async ({
	page,
}) => {
	await page.goto("/");
	await openFromHeader(page, "Advertise");
	await expect(title(page, "Advertise on AdTell")).toBeFocused();
	const footer = page.getByRole("contentinfo");
	await footer.getByRole("link", { name: "About", exact: true }).press("Enter");
	await expect(title(page, "About AdTell")).toBeFocused();
	await footer
		.getByRole("link", { name: "Privacy", exact: true })
		.press("Enter");
	await expect(title(page, "Privacy")).toBeFocused();
	await openFromHeader(page, "Sign in");
	await expect(title(page, "Sign in")).toBeFocused();
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("so do the advertiser pages, and signing out from one", async ({
	page,
	api,
}) => {
	await signIn(page, api);
	api.set("GET /api/analytics/stats", { status: 200, body: [] });
	api.set("GET /api/adserver/line-items", { status: 200, body: [] });
	await page.goto("/");
	for (const [link, name] of [
		["Stats", "Statistics"],
		["My ads", "My ads"],
		["Ad Demo", "Ad Demo"],
	]) {
		await openFromHeader(page, link);
		await expect(title(page, name)).toBeFocused();
	}
	await page
		.getByRole("banner")
		.getByRole("button", { name: "Sign out", exact: true })
		.press("Enter");
	await expect(title(page, FEED_TITLE)).toBeFocused();
});

test("Back to an unknown address goes to the link it was left by, Forward to the title", async ({
	page,
}) => {
	await page.goto("/no-such-page");
	await main(page).getByRole("link", { name: "Go to the news" }).press("Enter");
	await expect(title(page, FEED_TITLE)).toBeFocused();
	await page.goBack();
	// The link the reader left by is there again
	await expect(
		main(page).getByRole("link", { name: "Go to the news" }),
	).toBeFocused();
	await page.goForward();
	await expect(title(page, FEED_TITLE)).toBeFocused();
});

test("Back to an unknown address left by the header puts focus on its title", async ({
	page,
}) => {
	await page.goto("/no-such-page");
	await openFromHeader(page, "Advertise");
	await expect(title(page, "Advertise on AdTell")).toBeFocused();
	await page.goBack();
	await expect(title(page, "Page not found")).toBeFocused();
});

test("a story whose code and text come late gets focus on its title then", async ({
	page,
	api,
}) => {
	let releaseCode: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		releaseCode = resolve;
	});
	await page.route(STORY_CHUNK, async (route) => {
		await gate;
		await route.fallback();
	});
	const releaseText = api.hold(`GET /api/article/s-${OPENED}`);
	await page.goto("/");
	const askedForCode = page.waitForRequest(STORY_CHUNK);
	await openStory(page);
	await askedForCode;
	releaseCode();
	// The page is open, its text is not: there is no title to focus yet
	await expect(page).toHaveURL(`/news/s-${OPENED}`);
	await expect(main(page).getByRole("heading", { level: 1 })).toHaveCount(0);
	releaseText();
	await expect(title(page, STORY)).toBeFocused();
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("Home that fails to load after a page change has focus on its error title", async ({
	page,
	api,
}) => {
	await page.goto("/about");
	api.set("GET /api/feed", { status: 503, body: { error: "Asleep" } });
	await openFromHeader(page, "News");
	const failed = title(page, "Couldn’t load the news");
	await expect(failed).toBeVisible();
	await expect(failed).toBeFocused();
});

test("Back after a footer link puts focus on the title, not on another link there", async ({
	page,
}) => {
	await page.goto("/");
	await storyLink(page).scrollIntoViewIfNeeded();
	await page
		.getByRole("contentinfo")
		.getByRole("link", { name: "About", exact: true })
		.press("Enter");
	await expect(title(page, "About AdTell")).toBeFocused();
	await page.goBack();
	await expect(title(page, FEED_TITLE)).toBeFocused();
});

for (const viewport of [PHONE, { width: 1440, height: 900 }]) {
	test.describe(`Back at ${viewport.width} px`, () => {
		test.use({ viewport });

		test("puts focus on the story it came from and keeps the place", async ({
			page,
		}) => {
			await page.goto("/");
			await storyLink(page).focus();
			const before = (await storyLink(page).boundingBox())?.y ?? Number.NaN;
			await page.keyboard.press("Enter");
			await expect(title(page, STORY)).toBeFocused();
			await page.goBack();
			await expect(storyLink(page)).toBeFocused();
			await expect
				.poll(async () =>
					Math.abs(((await storyLink(page).boundingBox())?.y ?? 0) - before),
				)
				.toBeLessThanOrEqual(1);
		});
	});
}

test.describe("on a phone", () => {
	test.use({ viewport: PHONE });

	test("a link in the menu puts focus on the title, the same page keeps the menu button", async ({
		page,
	}) => {
		await page.goto("/");
		const menuButton = page
			.getByRole("banner")
			.getByRole("button", { name: "Menu", exact: true });
		const choose = async (name: string) => {
			await menuButton.press("Enter");
			await page
				.getByRole("navigation", { name: "Main menu", exact: true })
				.getByRole("link", { name, exact: true })
				.press("Enter");
		};
		await choose("Advertise");
		await expect(title(page, "Advertise on AdTell")).toBeFocused();
		await choose("Advertise");
		await expect(menuButton).toBeFocused();
	});
});

test("«Sign in» after a taken email keeps focus on the password with the form's code already loaded", async ({
	page,
	api,
}) => {
	api.set("POST /api/auth/register", { status: 409, body: { error: "taken" } });
	await page.goto("/login");
	await expect(title(page, "Sign in")).toBeVisible();
	await openFromHeader(page, "Sign up");
	await expect(title(page, "Sign up")).toBeFocused();
	await main(page).getByLabel("Email", { exact: true }).fill("a@example.com");
	for (const label of ["Password", "Confirm password"]) {
		await main(page).getByLabel(label, { exact: true }).fill("e2e-password-1");
	}
	await main(page).getByRole("button", { name: "Create account" }).click();
	await main(page)
		.getByRole("alert")
		.getByRole("link", { name: "Sign in", exact: true })
		.press("Enter");
	const password = main(page).getByLabel("Password", { exact: true });
	await expect(password).toBeFocused();
	// Focusing runs in a timeout: nothing after it takes the focus away
	await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
	await expect(password).toBeFocused();
});
