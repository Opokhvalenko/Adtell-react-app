import type { Page } from "@playwright/test";
import {
	CLS_LIMIT,
	E2E_AUCTION_ID,
	expect,
	readShifts,
	startAuction,
	test,
	trackShifts,
} from "./fixtures";
import {
	numberedStories,
	ownAdAtAskedSize,
	RIGHT_SLOT_ID,
	TOP_SLOT_ID,
} from "./mockData";

const AUCTION_DONE_MS = 10_000;
/** New rows come on top and push the others down inside the table: 0.05 at 1440 px. */
const REFILL_CLS_LIMIT = 0.06;
/** The name of our own ad server in the events: its ad sends a win and no bid. */
const OWN_BIDDER = "adtell";
/** `tableTop`: how far down the bids table may start, with its three rows it ends on the first
 *  screen. `below`: the slots that are wholly under the screen. */
const SCREENS = [
	{
		width: 375,
		height: 812,
		tableTop: 500,
		below: [TOP_SLOT_ID, RIGHT_SLOT_ID],
	},
	{ width: 1440, height: 900, tableTop: 380, below: [] },
] as const;
/** The bids of a usual auction here: both partners for the box, one for the banner. */
const USUAL_BIDS = [
	{ adUnitCode: RIGHT_SLOT_ID, bidder: "adtelligent", cpm: 5 },
	{ adUnitCode: TOP_SLOT_ID, bidder: "adtelligent", cpm: 5 },
	{ adUnitCode: RIGHT_SLOT_ID, bidder: "bidmatic", cpm: 0.19 },
] as const;

async function openAndFinish(page: Page) {
	await page.goto("/ads/demo");
	await expect(
		page.getByRole("button", { name: "Run again", exact: true }),
	).toBeEnabled({ timeout: AUCTION_DONE_MS });
}

type Bid = { adUnitCode: string; bidder: string; cpm: number };

/** Sends events as the ad module does: the partners are blocked in e2e. */
async function send(
	page: Page,
	type: string,
	bids: readonly Bid[],
	auctionId = E2E_AUCTION_ID,
) {
	await page.evaluate(
		({ type, bids, auctionId }) => {
			for (const bid of bids) {
				window.dispatchEvent(
					new CustomEvent("ads:prebid", {
						detail: {
							ts: Date.now(),
							type,
							payload: { ...bid, currency: "USD", auctionId },
						},
					}),
				);
			}
		},
		{ type, bids, auctionId },
	);
}

for (const { width, height, tableTop, below } of SCREENS) {
	test.describe(`Ad Demo at ${width}×${height}`, () => {
		test.use({ viewport: { width, height } });

		test("the auction comes first: its three bids are on the first screen, and nothing moves when they come", async ({
			page,
		}) => {
			await trackShifts(page);
			await openAndFinish(page);
			const main = page.getByRole("main");
			await expect(
				main.getByText("No bids this time. Run the auction again."),
			).toBeVisible();
			const slots = main.getByRole("heading", { name: "Preview slots" });
			const before = await slots.boundingBox();

			expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);

			// The two messages of the empty table are not of one length, so its text moves by itself
			await startAuction(page);
			const shifted = await readShifts(page);
			await send(page, "hb:bidResponse", USUAL_BIDS);
			const table = main.getByRole("table");
			await expect(table.getByRole("rowheader")).toHaveCount(USUAL_BIDS.length);
			// Between the bids and the first win the totals say so, in a line of their own
			await expect(main.getByText("No wins yet")).toHaveCount(2);
			expect(await slots.boundingBox()).toEqual(before);

			await send(page, "hb:bidWon", USUAL_BIDS.slice(1));
			await expect(main.getByText("No wins yet")).toHaveCount(0);
			const box = await table.boundingBox();
			if (!box) throw new Error("the bids table has no box");
			expect(box.y).toBeLessThanOrEqual(tableTop);
			expect(box.y + box.height).toBeLessThanOrEqual(height);
			const rule = await main
				.getByText("An AdTell ad", { exact: false })
				.boundingBox();
			expect(rule?.y).toBeGreaterThan(box.y + box.height);
			expect(await slots.boundingBox()).toEqual(before);
			expect((await readShifts(page)) - shifted).toBeLessThanOrEqual(CLS_LIMIT);

			await expect(main.getByRole("heading", { level: 2 })).toHaveText([
				"Auction",
				"Preview slots",
				"Google test ad",
			]);
			await expect(
				main.getByRole("region", { name: "Preview slots" }),
			).toContainText(
				"The auction above fills these two: a banner and a 300×250 box.",
			);
		});

		test("the next auction empties the table and fills it again, and nothing moves", async ({
			page,
		}) => {
			await trackShifts(page);
			await openAndFinish(page);
			const main = page.getByRole("main");
			await expect(
				main.getByText("No bids this time. Run the auction again."),
			).toBeVisible();
			// More rows than the table keeps room for
			const own = [TOP_SLOT_ID, RIGHT_SLOT_ID].map((adUnitCode) => ({
				adUnitCode,
				bidder: OWN_BIDDER,
				cpm: 2,
			}));
			const fill = async (auctionId: string) => {
				await send(page, "hb:bidResponse", USUAL_BIDS, auctionId);
				await send(page, "hb:bidWon", own, auctionId);
				await expect(main.getByRole("rowheader")).toHaveCount(
					USUAL_BIDS.length + own.length,
				);
			};
			await startAuction(page, "first");
			await fill("first");
			const slots = main.getByRole("heading", { name: "Preview slots" });
			const before = await slots.boundingBox();
			const shifted = await readShifts(page);

			await startAuction(page, "second");
			await expect(main.getByRole("rowheader")).toHaveCount(0);
			expect(await slots.boundingBox()).toEqual(before);
			await fill("second");
			expect(await slots.boundingBox()).toEqual(before);
			expect((await readShifts(page)) - shifted).toBeLessThanOrEqual(
				REFILL_CLS_LIMIT,
			);
		});

		test("a guest from Home sees only this page's slots, and a run that brings nothing leaves no old wins", async ({
			page,
			api,
		}) => {
			api.set("GET /api/feed", {
				status: 200,
				body: { items: numberedStories("s"), cursor: null },
			});
			api.set("GET /api/bid", ownAdAtAskedSize);
			await page.goto("/");
			await expect(page.locator(`#${TOP_SLOT_ID} iframe`)).toBeVisible({
				timeout: AUCTION_DONE_MS,
			});
			await page
				.getByRole("main")
				.getByRole("link", { name: "The ads here are a live auction demo" })
				.click();
			const auction = page.getByRole("region", { name: "Auction" });
			await expect(
				auction.getByRole("row", { name: /300×250 box/ }),
			).toBeVisible({ timeout: AUCTION_DONE_MS });
			await expect(auction.getByRole("rowheader")).toHaveCount(2);

			api.set("GET /api/bid", { status: 204 });
			await page
				.getByRole("button", { name: "Run again", exact: true })
				.click();
			await expect(
				auction.getByText("No bids this time. Run the auction again."),
			).toBeVisible({ timeout: AUCTION_DONE_MS });
			await expect(auction.getByRole("rowheader")).toHaveCount(0);
		});

		test("slots under the auction get their ads, and both wins are counted, without scrolling", async ({
			page,
			api,
		}) => {
			const asked: string[] = [];
			api.set("GET /api/bid", (request) => {
				asked.push(new URL(request.url()).searchParams.get("size") ?? "");
				return ownAdAtAskedSize(request);
			});
			const wins: string[] = [];
			api.set("POST /api/analytics/events", (request) => {
				wins.push(...(request.postData()?.match(/"event":"bidWon"/g) ?? []));
				return { status: 204 };
			});
			await openAndFinish(page);

			for (const id of [TOP_SLOT_ID, RIGHT_SLOT_ID]) {
				await expect(page.locator(`#${id} iframe`)).toHaveCount(1, {
					timeout: AUCTION_DONE_MS,
				});
			}
			for (const id of below) {
				const slot = await page.locator(`#${id}`).boundingBox();
				expect(slot?.y).toBeGreaterThan(height);
			}
			await expect
				.poll(() => wins.length, { timeout: AUCTION_DONE_MS })
				.toBe(2);
			expect(new Set(asked).size).toBe(2);
			expect(asked).toHaveLength(2);
			expect(await page.evaluate(() => window.scrollY)).toBe(0);
		});
	});
}

/** The fonts of Linux and Android are wider than a Mac's: about this much for each letter. */
const WIDER_LETTERS = "0.35px";

// At 320 the two labels of a win stand one under the other
for (const width of [320, 340, 375, 1440]) {
	test(`two AdTell wins and a bid that lost leave the slots in place at ${width}`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 812 });
		await openAndFinish(page);
		await page.evaluate((spacing) => {
			document.documentElement.style.letterSpacing = spacing;
		}, WIDER_LETTERS);
		const main = page.getByRole("main");
		const slots = main.getByRole("heading", { name: "Preview slots" });
		const before = await slots.boundingBox();

		await startAuction(page);
		await send(page, "hb:bidResponse", USUAL_BIDS.slice(2));
		await expect(main.getByText("No wins yet")).toHaveCount(2);
		expect(await slots.boundingBox()).toEqual(before);

		const ownWins = [RIGHT_SLOT_ID, TOP_SLOT_ID].map((adUnitCode) => ({
			adUnitCode,
			bidder: OWN_BIDDER,
			cpm: 5,
		}));
		await send(page, "hb:bidWon", ownWins);
		await expect(main.getByText("Direct", { exact: true })).toHaveCount(2);
		expect(await slots.boundingBox()).toEqual(before);
	});
}

test("the phone is turned: the table does not keep the height of its phone rows", async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await openAndFinish(page);
	const box = page
		.getByRole("main")
		.getByText("No bids this time. Run the auction again.")
		.locator("..");
	const phone = await box.boundingBox();
	await page.setViewportSize({ width: 812, height: 375 });
	await expect
		.poll(async () => (await box.boundingBox())?.height)
		.toBeLessThan(phone?.height ?? 0);
});

for (const width of [320, 375, 1440]) {
	test(`«Bidding finished» takes the place of «Live», and nothing moves, at ${width}`, async ({
		page,
		api,
	}) => {
		api.set("GET /api/bid", ownAdAtAskedSize);
		await page.setViewportSize({ width, height: 812 });
		await openAndFinish(page);
		const main = page.getByRole("main");
		const live = main.getByText("Live", { exact: true });
		const totals = main.locator("dl");
		await expect(live).toBeVisible();
		const before = await totals.boundingBox();

		await page.getByRole("button", { name: "Run again", exact: true }).click();
		await expect(main.getByText(/^Bidding finished at/)).toBeVisible({
			timeout: AUCTION_DONE_MS,
		});
		await expect(live).toHaveCount(0);
		expect(await totals.boundingBox()).toEqual(before);
	});
}

for (const width of [320, 375, 1440]) {
	test(`an auction without bids says so, and nothing moves, at ${width}`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 812 });
		await openAndFinish(page);
		const main = page.getByRole("main");
		const turn = (type: string) =>
			send(page, type, [{ adUnitCode: TOP_SLOT_ID, bidder: "", cpm: 0 }]);
		const noBids = main.getByText("No bids this time. Run the auction again.");
		// The page's own first auction is over: its end may not come between the two events below
		await expect(noBids).toBeVisible();
		await turn("hb:addAdUnits");
		await expect(
			main.getByText("No bids yet. They appear here after an auction."),
		).toBeVisible();
		const slots = main.getByRole("heading", { name: "Preview slots" });
		const before = await slots.boundingBox();
		await turn("hb:bidsBackHandler:none");
		await expect(noBids).toBeVisible();
		expect(await slots.boundingBox()).toEqual(before);
	});
}

test("while our own ad is on its way the table does not say that there were no bids", async ({
	page,
	api,
}) => {
	await openAndFinish(page);
	const main = page.getByRole("main");
	const noBids = main.getByText("No bids this time. Run the auction again.");
	await expect(noBids).toBeVisible();

	// The second auction: Prebid is there already, so its bidding ends well before our server's 2 s
	// limit. The box gets our ad, the banner nothing
	api.set("GET /api/bid", (request) =>
		new URL(request.url()).searchParams.get("size") === "300x250"
			? ownAdAtAskedSize(request)
			: { status: 204 },
	);
	const release = api.hold("GET /api/bid");
	await page.getByRole("button", { name: "Run again", exact: true }).click();
	await expect(main.getByText(/^Bidding finished at/)).toBeVisible();
	await expect(
		main.getByText("No bids yet. They appear here after an auction."),
	).toBeVisible();
	release();
	await expect(main.getByRole("table").getByRole("rowheader")).toHaveCount(1, {
		timeout: AUCTION_DONE_MS,
	});
});
