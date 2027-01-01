import type { Locator, Page } from "@playwright/test";
import { E2E_AUCTION_ID, expect, startAuction, test } from "./fixtures";

const AUCTION_DONE_MS = 10_000;
const NARROWEST = { width: 320, height: 700 };
const BOX = "ad-right-bidmatic";

type Bid = { bidder: string; cpm: number };

/** Sends an event as the ad module does, so the widest texts do not depend on a live auction. */
async function send(page: Page, type: string, { bidder, cpm }: Bid) {
	await page.evaluate(
		(detail) => window.dispatchEvent(new CustomEvent("ads:prebid", { detail })),
		{
			ts: Date.now(),
			type,
			payload: { adUnitCode: BOX, bidder, cpm, auctionId: E2E_AUCTION_ID },
		},
	);
}

const fits = (loc: Locator) =>
	loc.evaluate((el) => el.scrollWidth <= el.clientWidth);

async function openAndFinish(page: Page) {
	await page.goto("/ads/demo");
	const runAgain = page.getByRole("button", { name: "Run again", exact: true });
	await expect(runAgain).toBeEnabled({ timeout: AUCTION_DONE_MS });
	return runAgain;
}

test.describe("Ad Demo on the narrowest phone", () => {
	test.use({ viewport: NARROWEST, hasTouch: true, isMobile: true });

	// 105 %: the fonts of Linux and Android are wider than a Mac's
	for (const fontSize of ["100%", "105%"]) {
		test(`the bids table and the price tile show whole, text at ${fontSize}`, async ({
			page,
		}) => {
			await openAndFinish(page);
			await page.evaluate((size) => {
				document.documentElement.style.fontSize = size;
			}, fontSize);
			await startAuction(page);
			await send(page, "hb:bidResponse", { bidder: "adtelligent", cpm: 12.5 });
			await send(page, "hb:bidResponse", { bidder: "bidmatic", cpm: 0.2 });
			await send(page, "hb:bidWon", { bidder: "adtell", cpm: 12.6 });

			const main = page.getByRole("main");
			const table = main.getByRole("region", { name: "Bids" });
			await expect(table.getByRole("columnheader")).toHaveCount(3);
			await expect(
				table.getByText("Lost to an AdTell ad", { exact: true }).first(),
			).toBeVisible();
			expect(await fits(table)).toBe(true);

			const price = main
				.locator("dl > div")
				.filter({ hasText: "Avg winning CPM" })
				.getByRole("definition")
				.first();
			await expect(price).toContainText("USD");
			expect(await fits(price)).toBe(true);
		});
	}

	test("the event log opens on the screen, right under its button", async ({
		page,
	}) => {
		await openAndFinish(page);
		const button = page.getByRole("button", { name: "Show event log" });
		await button.scrollIntoViewIfNeeded();
		await button.press("Enter");
		const hide = page.getByRole("button", { name: "Hide event log" });
		const list = page
			.getByRole("main")
			.getByRole("list")
			.filter({
				has: page.locator("summary"),
			});
		await expect(list).toBeVisible();
		const [above, below] = await Promise.all([
			hide.boundingBox(),
			list.boundingBox(),
		]);
		expect(above && below).toBeTruthy();
		if (!above || !below) return;
		const gap = below.y - (above.y + above.height);
		expect(gap).toBeGreaterThanOrEqual(0);
		// Room for the line «Latest 20 of 57 events», nothing more
		expect(gap).toBeLessThanOrEqual(48);
	});
});

test("«Run again» says when its bidding is over, and nothing moves", async ({
	page,
}) => {
	const runAgain = await openAndFinish(page);
	const status = page.getByRole("main").getByRole("status").first();
	// The page's own first auction may only say that it brought no bids
	await expect(status).not.toContainText("Bidding finished");
	const slots = page.getByRole("heading", { name: "Preview slots" });
	const before = await slots.boundingBox();
	await runAgain.press("Enter");
	await expect(status).toHaveText(/^Bidding finished at \d{2}:\d{2}:\d{2}\./, {
		timeout: AUCTION_DONE_MS,
	});
	expect(await slots.boundingBox()).toEqual(before);
	await expect(runAgain).toBeFocused();
});
