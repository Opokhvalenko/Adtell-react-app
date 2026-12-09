import { expect, test } from "./fixtures";

const PHONE = { width: 375, height: 740 };

// A missing `/assets/*.js` is not checked here: `vite preview` answers every path with the app,
// unlike Vercel. The Vercel rule is covered by `src/test/staticHost.test.ts`.
test.describe("routes", () => {
	test("an unknown address shows the 404 page with the path and a way home", async ({
		page,
	}) => {
		await page.goto("/no/such-page");
		const main = page.getByRole("main");
		await expect(
			main.getByRole("heading", { name: "Page not found", exact: true }),
		).toBeVisible();
		await expect(
			main.getByText("/no/such-page", { exact: true }),
		).toBeVisible();
		await expect(page).toHaveTitle("Page not found · AdTell");

		await main
			.getByRole("link", { name: "Go to the news", exact: true })
			.click();
		await expect(page).toHaveURL("/");
	});

	test("a guest sent to a tool page lands on sign-in", async ({ page }) => {
		await page.goto("/ads/demo");
		await expect(page).toHaveURL("/login");
		await expect(
			page
				.getByRole("main")
				.getByRole("heading", { name: "Sign in", exact: true }),
		).toBeVisible();
	});
});

test.describe("phone menu", () => {
	test.use({ viewport: PHONE });

	test("opens, closes on Escape and gives focus back to the Menu button", async ({
		page,
	}) => {
		await page.goto("/");
		const banner = page.getByRole("banner");
		const menuButton = banner.getByRole("button", {
			name: "Menu",
			exact: true,
		});

		await menuButton.click();
		await expect(menuButton).toHaveAttribute("aria-expanded", "true");
		const panel = page.getByRole("navigation", {
			name: "Main menu",
			exact: true,
		});
		await expect(
			panel.getByRole("link", { name: "Sign in", exact: true }),
		).toBeVisible();

		await page.keyboard.press("Escape");
		await expect(panel).toHaveCount(0);
		await expect(menuButton).toHaveAttribute("aria-expanded", "false");
		await expect(menuButton).toBeFocused();
	});

	test("a link in the menu navigates and closes it", async ({ page }) => {
		await page.goto("/");
		const banner = page.getByRole("banner");
		await banner.getByRole("button", { name: "Menu", exact: true }).click();
		await page
			.getByRole("navigation", { name: "Main menu", exact: true })
			.getByRole("link", { name: "Advertise", exact: true })
			.click();

		await expect(page).toHaveURL("/advertise");
		await expect(
			page.getByRole("navigation", { name: "Main menu", exact: true }),
		).toHaveCount(0);
	});
});
