import type { Page } from "@playwright/test";
import { isDayRequest, statsAnswer } from "../src/test/statsAnswer";
import type { ApiMock } from "./fixtures";
import { expect, STATS_BY_DAY, signIn, test } from "./fixtures";

const HTTP_OK = 200;
const DAY_MS = 86_400_000;
const LAPTOP = { width: 1440, height: 900 };
const PHONE_BELOW = 640;
/** Room for wider fonts on Linux. */
const SPARE = 1.05;
/** The title of a phone is a little lower than the buttons beside it. */
const LEVEL_PX = 3;
/** Box edges are fractions of a pixel. */
const SUBPIXEL = 1;

const dayAgo = (ago: number) =>
	new Date(Date.now() - ago * DAY_MS).toISOString().slice(0, 10);

const EVENTS = [
	{ event: "auctionInit", adapter: "prebid", count: 357, bids: 0, wins: 0 },
	{ event: "bidResponse", adapter: "prebid", count: 624, bids: 624, wins: 0 },
	{ event: "bidWon", adapter: "adtell", count: 762, bids: 762, wins: 762 },
	{ event: "bidWon", adapter: "prebid", count: 17, bids: 0, wins: 17 },
].map((row) => ({ ...row, cpmAvg: row.wins > 0 ? 1.17 : null }));
const ROWS = [0, 1, 2].flatMap((ago) =>
	EVENTS.map((row) => ({ ...row, day: dayAgo(ago) })),
);

const totals = (page: Page) => page.getByRole("list", { name: "Totals" });
const card = (page: Page, name: string) =>
	totals(page).getByRole("listitem").filter({ hasText: name });
const chart = (page: Page) => page.getByRole("region", { name: "Day by day" });

async function open(page: Page, api: ApiMock, path = "/stats"): Promise<void> {
	await signIn(page, api);
	for (const key of ["GET /api/analytics/stats", STATS_BY_DAY])
		api.set(key, (request) => {
			const url = new URL(request.url());
			const event = url.searchParams.get("event");
			const rows = ROWS.filter((r) => event === null || r.event === event);
			return {
				status: HTTP_OK,
				body: isDayRequest(url) ? rows : statsAnswer(rows),
			};
		});
	await page.goto(path);
	await expect(
		chart(page).locator(".recharts-bar-rectangle path").first(),
	).toBeVisible();
	await expect(card(page, "Wins")).toContainText("2,337");
	await page.evaluate(() => document.fonts.ready);
}

test("at 1440 × 900 the totals and the bars of events are on the first screen, with two requests", async ({
	page,
	api,
}) => {
	await page.setViewportSize(LAPTOP);
	await open(page, api);
	await expect(card(page, "Auctions")).toContainText("1,071");
	await expect(card(page, "Bids")).toContainText("4,158");
	await expect(page.getByText(/^One auction fills/)).toBeVisible();
	const counts = await chart(page)
		.getByLabel("Events and wins by day")
		.boundingBox();
	if (!counts) throw new Error("no chart");
	expect((counts.y + counts.height) * SPARE).toBeLessThanOrEqual(LAPTOP.height);
	expect(api.count("GET /api/analytics/stats")).toBe(1);
	expect(api.count(STATS_BY_DAY)).toBe(1);
});

for (const width of [320, 375, PHONE_BELOW, 768, 1440]) {
	test(`at ${width} px CSV and Copy stand level with the title, at the right edge`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await open(page, api);
		const title = await page.getByRole("heading", { level: 1 }).boundingBox();
		const csv = await page
			.getByRole("button", { name: "CSV", exact: true })
			.boundingBox();
		const copy = await page
			.getByRole("button", { name: "Copy CSV to clipboard" })
			.boundingBox();
		const cards = await totals(page).boundingBox();
		if (!title || !csv || !copy || !cards) throw new Error("not on screen");
		const middle = (box: typeof title) => box.y + box.height / 2;
		expect(Math.abs(middle(title) - middle(csv))).toBeLessThanOrEqual(LEVEL_PX);
		const right = (box: typeof title) => box.x + box.width;
		expect(Math.abs(right(copy) - right(cards))).toBeLessThanOrEqual(SUBPIXEL);
	});
}

for (const width of [PHONE_BELOW, 768, 1440]) {
	test(`at ${width} px «Run again» on Ad Demo stands level with the title too`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto("/ads/demo");
		const title = await page.getByRole("heading", { level: 1 }).boundingBox();
		const run = await page
			.getByRole("button", { name: "Run again" })
			.boundingBox();
		if (!title || !run) throw new Error("not on screen");
		const middle = (box: typeof title) => box.y + box.height / 2;
		expect(Math.abs(middle(title) - middle(run))).toBeLessThanOrEqual(LEVEL_PX);
	});
}

for (const width of [320, 375, PHONE_BELOW, 768, 1024, 1280, 1440, 1700]) {
	test(`at ${width} px a filter by event explains the dashes and does not move the filters`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await open(page, api);
		if (width < PHONE_BELOW)
			await page.getByRole("button", { name: "Filters", exact: true }).click();
		const event = page.getByRole("combobox", { name: "Event", exact: true });
		const top = () =>
			event.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
		const before = await top();
		await event.selectOption("bidWon");
		await expect(card(page, "Bids")).toContainText("Not for one event");
		await expect(card(page, "Auctions")).toContainText("Only without filters");
		// It compares the wins with a number that is not there now
		await expect(page.getByText(/^One auction fills/)).toBeHidden();
		expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(SUBPIXEL);
		if (width < PHONE_BELOW) {
			// A hint of two lines would move the page, so each has room for a wider font
			const lines = await totals(page)
				.getByText(/^(Not for one event|Only without filters)$/)
				.evaluateAll((hints) =>
					hints.map((el) => {
						const text = document.createRange();
						text.selectNodeContents(el);
						return text.getBoundingClientRect().width / el.clientWidth;
					}),
				);
			expect(lines).toHaveLength(2);
			expect(Math.max(...lines) * SPARE).toBeLessThanOrEqual(1);
		}
		const cut = await totals(page)
			.locator("span")
			.evaluateAll((spans) =>
				spans
					.filter((el) => el.scrollWidth > el.clientWidth)
					.map((el) => el.textContent),
			);
		expect(cut).toEqual([]);
		const sideways = await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		);
		expect(sideways).toBeLessThanOrEqual(0);
	});
}

test("on a 320 px phone filters with no result do not move the chart", async ({
	page,
	api,
}) => {
	await page.setViewportSize({ width: 320, height: 667 });
	await open(page, api);
	const top = async () => (await chart(page).boundingBox())?.y;
	const before = await top();
	await page.goto("/stats?event=pageLoad");
	await expect(card(page, "Wins")).toContainText("No matches");
	expect(await top()).toBe(before);
});

test("«Reset filters» above the totals keeps the page at its top, with the focus on the title", async ({
	page,
	api,
}) => {
	await page.setViewportSize(LAPTOP);
	await open(page, api, "/stats?event=bidWon");
	await expect(page.getByText("1 filter is on.")).toBeVisible();
	await page.getByRole("button", { name: "Reset filters" }).first().click();
	await expect(card(page, "Auctions")).toContainText("1,071");
	await expect(page.getByText("All events of these dates.")).toBeVisible();
	await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("at 1440 × 900 and on a phone a failed table is said beside the dashes, and «Try again» there brings the totals", async ({
	page,
	api,
}) => {
	for (const size of [LAPTOP, { width: 320, height: 667 }]) {
		await page.setViewportSize(size);
		await open(page, api);
		api.set("GET /api/analytics/stats", { status: 429, body: {} });
		await page.reload();
		await expect(card(page, "Wins")).toContainText("—");
		const said = page.getByText("The totals did not load.", { exact: true });
		await expect(said).toBeInViewport({ ratio: 1 });
		const retry = page.getByRole("button", { name: "Try again" }).first();
		await expect(retry).toBeInViewport({ ratio: 1 });
		api.set("GET /api/analytics/stats", {
			status: HTTP_OK,
			body: statsAnswer(ROWS),
		});
		await retry.click();
		await expect(card(page, "Wins")).toContainText("2,337");
		await expect(said).toBeHidden();
		await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
	}
});
