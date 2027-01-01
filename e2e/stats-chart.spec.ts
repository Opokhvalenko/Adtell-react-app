import type { Page } from "@playwright/test";
import { OFFLINE_TEXT } from "../src/components/wakeUpText";
import { statsAnswer } from "../src/test/statsAnswer";
import type { ApiMock } from "./fixtures";
import {
	CLS_LIMIT,
	expect,
	readShifts,
	STATS_BY_DAY,
	signIn,
	test,
	trackShifts,
} from "./fixtures";

const HTTP_OK = 200;
const DAY_MS = 86_400_000;
/** Days the backend keeps events, today included. */
const KEPT_DAYS = 8;
/** The built file with Recharts in it. */
const CHART_FILE = /\/assets\/DayBars-[^/]+\.js$/;
const SIZES = [320, 375, 1280].map((width) => ({ width, height: 800 }));

/** `YYYY-MM-DD` of the UTC day `ago` days before now. */
const dayAgo = (ago: number) =>
	new Date(Date.now() - ago * DAY_MS).toISOString().slice(0, 10);
/** "28 Dec", as the chart writes it. */
const short = (day: string) =>
	new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "short",
		timeZone: "UTC",
	}).format(new Date(day));

/** Nine days of events, today and the partly deleted day included; no wins today. */
const DAYS = Array.from({ length: KEPT_DAYS + 1 }, (_, ago) => ({
	day: dayAgo(ago),
	count: 12_000 + ago * 700,
	wins: ago === 0 ? 0 : 900 + ago * 40,
	cpmAvg: ago === 0 ? null : 2.604,
}));

const chart = (page: Page) => page.getByRole("region", { name: "Day by day" });
const counts = (page: Page) => chart(page).getByLabel("Events and wins by day");
const price = (page: Page) => chart(page).getByLabel("eCPM, USD by day");
const tableFrame = (page: Page) =>
	page.getByRole("region", { name: "Statistics table" });

async function open(page: Page, api: ApiMock, path = "/stats"): Promise<void> {
	await signIn(page, api);
	api.set("GET /api/analytics/stats", {
		status: HTTP_OK,
		body: statsAnswer([
			{
				day: dayAgo(1),
				event: "bidWon",
				adapter: "adtell",
				count: 9,
				wins: 9,
				cpmAvg: 2.6,
			},
		]),
	});
	api.set(STATS_BY_DAY, (request) => {
		const from = new URL(request.url()).searchParams.get("from") ?? "";
		return { status: HTTP_OK, body: DAYS.filter((d) => d.day >= from) };
	});
	await page.goto(path);
	await expect(
		tableFrame(page).getByText("Bid won", { exact: true }),
	).toBeVisible();
}

test.describe("Stats chart", () => {
	for (const size of SIZES) {
		test(`at ${size.width} px 30 days show the kept days, both incomplete ones named, eCPM on its own axis`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			// Only a link has so many days: the calendar offers the kept ones
			await open(page, api, `/stats?from=${dayAgo(29)}&to=${dayAgo(0)}`);
			// Nine days with events and wins, but no wins today
			await expect(
				counts(page).locator(".recharts-bar-rectangle path"),
			).toHaveCount(KEPT_DAYS + 1 + KEPT_DAYS);
			await expect(
				price(page).locator(".recharts-bar-rectangle path"),
			).toHaveCount(KEPT_DAYS);
			await expect(
				chart(page).getByText(`${short(dayAgo(0))} is not over yet`, {
					exact: true,
				}),
			).toBeVisible();
			await expect(
				chart(page).getByText(`${short(dayAgo(KEPT_DAYS))}: Partly deleted`, {
					exact: true,
				}),
			).toBeVisible();
			// Round numbers, and a price axis that ends near the prices, not near the events
			const ticks = (at: ReturnType<typeof counts>) =>
				at
					.locator(
						".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value",
					)
					.allTextContents();
			expect(await ticks(counts(page))).toEqual([
				"0",
				"5,000",
				"10,000",
				"15,000",
				"20,000",
			]);
			expect(await ticks(price(page))).toEqual([
				"0.00",
				"1.00",
				"2.00",
				"3.00",
				"4.00",
			]);
			// Nothing is cut or wider than the screen
			const box = await chart(page).evaluate((el) => ({
				sideways: document.documentElement.scrollWidth - window.innerWidth,
				inside: el.scrollHeight - el.clientHeight,
			}));
			expect(box.sideways).toBeLessThanOrEqual(0);
			expect(box.inside).toBeLessThanOrEqual(0);
		});
	}

	test("the page does not wait for the chart file, and the table does not move when it comes", async ({
		page,
		api,
	}) => {
		await trackShifts(page);
		let release: () => void = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		await page.route(CHART_FILE, async (route) => {
			await held;
			await route.continue();
		});
		await open(page, api);
		await expect(
			page.getByRole("heading", { name: "Statistics" }),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "CSV", exact: true }),
		).toBeEnabled();
		await expect(chart(page).getByText("Loading the chart…")).toBeVisible();
		const top = async () => (await tableFrame(page).boundingBox())?.y;
		const before = await top();
		const shifted = await readShifts(page);
		release();
		await expect(counts(page)).toBeVisible();
		expect(await top()).toBe(before);
		expect((await readShifts(page)) - shifted).toBeLessThanOrEqual(CLS_LIMIT);
	});

	test("a chart file that does not come says so, leaves the table, and Try again asks for it", async ({
		page,
		api,
	}) => {
		let asked = 0;
		await page.route(CHART_FILE, (route) => {
			asked += 1;
			return route.abort();
		});
		await open(page, api);
		const failed = chart(page).getByRole("alert");
		await expect(failed).toHaveText(/^Part of the page did not load\./);
		await expect(page.getByRole("cell", { name: "Bid won" })).toBeVisible();
		const days = api.count(STATS_BY_DAY);
		const before = asked;
		await chart(page).getByRole("button", { name: "Try again" }).click();
		await expect.poll(() => asked).toBeGreaterThan(before);
		await expect(failed).toHaveText(/^Part of the page did not load\./);
		// The numbers are there: only the file is asked for again
		expect(api.count(STATS_BY_DAY)).toBe(days);
	});

	test("Try again for the chart file while offline says so, asks for nothing, and draws once back online", async ({
		page,
		api,
		context,
	}) => {
		let asked = 0;
		let broken = true;
		await page.route(CHART_FILE, (route) => {
			asked += 1;
			return broken ? route.abort() : route.continue();
		});
		await open(page, api);
		const failed = chart(page).getByRole("alert");
		await expect(failed).toHaveText(/^Part of the page did not load\./);
		broken = false;
		const before = asked;

		await context.setOffline(true);
		await chart(page).getByRole("button", { name: "Try again" }).click();
		await expect(chart(page).getByText(OFFLINE_TEXT)).toBeVisible();
		expect(asked).toBe(before);

		await context.setOffline(false);
		await expect(counts(page)).toBeVisible();
		expect(asked).toBeGreaterThan(before);
	});

	test("today is lighter, and the pointer and the arrow keys name the day in both charts", async ({
		page,
		api,
	}) => {
		await open(page, api);
		// The default dates: two full days and today
		const bars = price(page).locator(".recharts-bar-rectangle path");
		await expect(bars).toHaveCount(2);
		const events = counts(page).locator(".recharts-bar-rectangle path");
		await expect(events).toHaveCount(5);
		const opacity = (at: number) =>
			events.nth(at).getAttribute("fill-opacity").then(Number);
		expect(await opacity(0)).toBe(1);
		expect(await opacity(1)).toBe(1);
		expect(await opacity(2)).toBeLessThan(1);

		const tooltip = chart(page).locator(".recharts-tooltip-wrapper");
		await events.nth(2).hover();
		await expect(tooltip.first()).toContainText(
			/\d{4}, not over yet.*Events: 12,000.*Wins: 0/,
		);
		await events.nth(1).hover();
		await expect(tooltip.first()).toContainText("Events: 12,700");
		await expect(tooltip.last()).toContainText("eCPM, USD: 2.60");

		await page.mouse.move(0, 0);
		await expect(tooltip.first()).toBeHidden();
		await counts(page).focus();
		await page.keyboard.press("ArrowRight");
		await expect(tooltip.first()).toBeVisible();
		await expect(tooltip.first()).toContainText(
			/\d{4}.*Events: 1\d,\d{3}.*Wins: \d/,
		);
		await expect(tooltip.last()).toContainText(/eCPM, USD: 2\.60/);
	});
});
