import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./fixtures";

const HEIGHT = 900;

/** Larger text takes the bar's room first: it must still fit. */
const LARGER_TEXT = "110%";

const barLink = (page: Page) =>
	page
		.getByRole("banner")
		.getByRole("navigation", { name: "Main", exact: true })
		.getByRole("link", { name: "About", exact: true });

/** The header is one row: a link too many would push the page sideways or touch the buttons. */
async function expectHeaderFits(page: Page) {
	const [sideways, room] = await page.evaluate(() => {
		const nav = document.querySelector("header nav");
		const actions = document.querySelector('[data-testid="header-actions"]');
		if (!nav || !actions) throw new Error("no nav or actions in the header");
		return [
			document.documentElement.scrollWidth - window.innerWidth,
			actions.getBoundingClientRect().left - nav.getBoundingClientRect().right,
		];
	});
	expect(sideways).toBeLessThanOrEqual(0);
	expect(room).toBeGreaterThan(0);
}

for (const { width, reader } of [
	{ width: 1024, reader: "guest" },
	{ width: 1280, reader: "guest" },
	{ width: 1280, reader: "signed-in reader" },
]) {
	test(`About is in the bar for a ${reader} at ${width} px and opens the page`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width, height: HEIGHT });
		if (reader !== "guest") await signIn(page, api);
		await page.goto("/privacy");
		// About is there during the session check too: wait for the whole bar
		if (reader !== "guest") {
			await expect(
				page.getByRole("banner").getByRole("link", { name: "My ads" }),
			).toBeVisible();
		}
		await expect(barLink(page)).toBeVisible();
		await expectHeaderFits(page);
		await barLink(page).click();
		await expect(page).toHaveURL("/about");
		await expect(barLink(page)).toHaveAttribute("aria-current", "page");
	});
}

for (const width of [1024, 1279]) {
	test(`a signed-in reader has no About in the bar at ${width} px, the rest fits`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width, height: HEIGHT });
		await signIn(page, api);
		let release = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		await page.route("**/api/auth/me", async (route) => {
			await held;
			await route.fallback();
		});
		await page.goto("/privacy");
		// Not during the session check either: it would show for a moment and go
		await expect(page.getByTestId("auth-placeholder")).toBeVisible();
		await expect(barLink(page)).toBeHidden();

		release();
		await expect(
			page.getByRole("banner").getByRole("link", { name: "My ads" }),
		).toBeVisible();
		await expect(barLink(page)).toBeHidden();
		await expectHeaderFits(page);
	});
}

/** 1279 is the last width without icons in the bar, 1280 the first with them. */
for (const { width, icons } of [
	{ width: 1024, icons: false },
	{ width: 1279, icons: false },
	{ width: 1280, icons: true },
]) {
	for (const reader of ["guest", "signed-in reader"]) {
		test(`the bar of a ${reader} fits at ${width} px with larger text, icons: ${icons}`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: HEIGHT });
			if (reader !== "guest") await signIn(page, api);
			await page.goto("/");
			await page.evaluate((size) => {
				document.documentElement.style.fontSize = size;
			}, LARGER_TEXT);
			const bar = page
				.getByRole("banner")
				.getByRole("navigation", { name: "Main", exact: true });
			const adDemo = bar.getByRole("link", { name: "Ad Demo", exact: true });
			await expect(adDemo).toBeVisible();
			await expect(
				page
					.getByRole("banner")
					.getByText(reader === "guest" ? "Try the demo account" : "Sign out"),
			).toBeVisible();
			await expect(adDemo.locator("svg")).toBeVisible({ visible: icons });
			await expectHeaderFits(page);

			await adDemo.click();
			await expect(page).toHaveURL("/ads/demo");
		});
	}
}

test.describe("in the phone menu", () => {
	test.use({ hasTouch: true, isMobile: true });

	test("a guest opens Ad Demo from it, with its icon", async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 568 });
		await page.goto("/");
		await page.getByRole("button", { name: "Menu", exact: true }).click();
		const link = page
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("link", { name: "Ad Demo", exact: true });
		await expect(link.locator("svg")).toBeVisible();
		await link.click();
		await expect(page).toHaveURL("/ads/demo");
	});

	for (const signedIn of [false, true]) {
		test(`About is there, signed in: ${signedIn}`, async ({ page, api }) => {
			await page.setViewportSize({ width: 320, height: 568 });
			if (signedIn) await signIn(page, api);
			await page.goto("/privacy");
			await page.getByRole("button", { name: "Menu", exact: true }).click();
			const menu = page.getByRole("navigation", { name: "Main menu" });
			await expect(menu.getByRole("link", { name: "My ads" })).toHaveCount(
				signedIn ? 1 : 0,
			);
			await menu.getByRole("link", { name: "About", exact: true }).click();
			await expect(page).toHaveURL("/about");
		});
	}
});
