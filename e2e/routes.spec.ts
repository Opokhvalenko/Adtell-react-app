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

	for (const path of ["/stats", "/ads/mine", "/ads/create"]) {
		test(`a guest sent to ${path} lands on sign-in`, async ({ page }) => {
			await page.goto(path);
			await expect(page).toHaveURL("/login");
			await expect(
				page
					.getByRole("main")
					.getByRole("heading", { name: "Sign in", exact: true }),
			).toBeVisible();
		});
	}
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

test.describe("brand mark", () => {
	const DESKTOP = { width: 1440, height: 900 };
	// The decorative square around the mark: `size-6` = 1.5rem at the default 16 px root
	const SQUARE_PX = 24;
	// The SVG box is smaller than its square and centred in it; a box that fills or leaves the square fails
	const CENTRE_TOLERANCE_PX = 0.5;
	for (const viewport of [PHONE, DESKTOP]) {
		test(`the home link draws the mark as an SVG centred in its square at ${viewport.width} px`, async ({
			page,
		}) => {
			await page.setViewportSize(viewport);
			await page.goto("/");
			const home = page
				.getByRole("banner")
				.getByRole("link", { name: "AdTell", exact: true });
			const mark = home.locator("svg");
			await expect(mark).toHaveCount(1);

			const boxes = await mark.evaluate((svg) => {
				// From the parent: the svg is `aria-hidden` itself
				const square = svg.parentElement?.closest('[aria-hidden="true"]');
				if (!square) throw new Error("the mark has no decorative square");
				const own = svg.getBoundingClientRect();
				const outer = square.getBoundingClientRect();
				return {
					svg: { x: own.x, y: own.y, width: own.width, height: own.height },
					square: {
						x: outer.x,
						y: outer.y,
						width: outer.width,
						height: outer.height,
					},
				};
			});
			expect(boxes.square.width).toBe(SQUARE_PX);
			expect(boxes.square.height).toBe(SQUARE_PX);
			expect(boxes.svg.width).toBeGreaterThan(0);
			expect(boxes.svg.width).toBeLessThan(SQUARE_PX);
			expect(boxes.svg.height).toBeGreaterThan(0);
			expect(boxes.svg.height).toBeLessThan(SQUARE_PX);
			const offsetX =
				boxes.svg.x - boxes.square.x - (SQUARE_PX - boxes.svg.width) / 2;
			const offsetY =
				boxes.svg.y - boxes.square.y - (SQUARE_PX - boxes.svg.height) / 2;
			expect(Math.abs(offsetX)).toBeLessThan(CENTRE_TOLERANCE_PX);
			expect(Math.abs(offsetY)).toBeLessThan(CENTRE_TOLERANCE_PX);
		});
	}
});
