import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import type { ApiMock } from "./fixtures";
import { expect, signIn, test } from "./fixtures";

const STATS = "GET /api/analytics/stats";
const HTTP_OK = 200;
const SMALL_PHONE = { width: 320, height: 640 };
const PHONE = { width: 375, height: 740 };
const DESKTOP = { width: 1280, height: 800 };

/** Rows grouped the way the request asks, with the longest label and the largest numbers. */
function serveStats(api: ApiMock): void {
	api.set(STATS, (request) => {
		const groupBy =
			new URL(request.url()).searchParams.get("groupBy")?.split(",") ?? [];
		const row = (event: string, adapter: string, count: number) => ({
			...(groupBy.includes("day") && { day: "2026-12-13" }),
			...(groupBy.includes("event") && { event }),
			...(groupBy.includes("adapter") && { adapter }),
			count,
			wins: event === "bidWon" ? count : 0,
			cpmAvg: event === "bidWon" ? 999.99 : null,
		});
		return {
			status: HTTP_OK,
			body: [
				row("bidWon", "adtell", 2_147_483_647),
				row("adRenderFailed", "prebid", 1),
				row("pageLoad", "", 300),
			],
		};
	});
}

async function openStats(page: Page, api: ApiMock): Promise<void> {
	await signIn(page, api);
	serveStats(api);
	await page.goto("/stats");
	await expect(
		page.getByRole("cell", { name: "Ad failed to show" }),
	).toBeVisible();
}

const frame = (page: Page) =>
	page.getByRole("region", { name: "Statistics table" });

/** How far the page and the table frame are wider than what they show. */
async function overflow(page: Page) {
	const pageOverflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	const frameOverflow = await frame(page).evaluate(
		(el) => el.scrollWidth - el.clientWidth,
	);
	return { pageOverflow, frameOverflow };
}

test.describe("Stats", () => {
	for (const size of [SMALL_PHONE, PHONE]) {
		test(`at ${size.width} px the table scrolls in its own frame, by keyboard too`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openStats(page, api);

			const { pageOverflow, frameOverflow } = await overflow(page);
			expect(pageOverflow).toBeLessThanOrEqual(0);
			expect(frameOverflow).toBeGreaterThan(0);

			await frame(page).focus();
			await page.keyboard.press("ArrowRight");
			await expect
				.poll(() => frame(page).evaluate((el) => el.scrollLeft))
				.toBeGreaterThan(0);
		});
	}

	test("at 1280 px the whole table fits", async ({ page, api }) => {
		await page.setViewportSize(DESKTOP);
		await openStats(page, api);
		const { pageOverflow, frameOverflow } = await overflow(page);
		expect(pageOverflow).toBeLessThanOrEqual(0);
		expect(frameOverflow).toBeLessThanOrEqual(0);
	});

	test("shows names in words and asks again after a Group by click", async ({
		page,
		api,
	}) => {
		await openStats(page, api);
		await expect(page.getByRole("cell", { name: "Bid won" })).toBeVisible();
		await expect(page.getByRole("cell", { name: "AdTell ad" })).toBeVisible();
		await expect(
			page.getByRole("cell", { name: "13 Dec 2026" }).first(),
		).toBeVisible();

		const group = page.getByRole("group", { name: "Group by" });
		await group.getByRole("button", { name: "Adapter" }).click();
		await expect
			.poll(() => api.calls.filter((c) => c.startsWith(STATS)).at(-1) ?? "")
			.toContain("groupBy=day%2Cevent&");
		await expect(
			page.getByRole("columnheader", { name: /^Adapter/ }),
		).toHaveCount(0);
	});

	test("the chart names days like the table, one point per day", async ({
		page,
		api,
	}) => {
		// Day + Event + Adapter: three rows of the same day
		await openStats(page, api);
		await page.getByRole("button", { name: "Chart" }).click();
		const dialog = page.getByRole("dialog");
		// Axis ticks; the ISO day must not show anywhere in the chart
		await expect(dialog.getByText("13 Dec", { exact: true })).toHaveCount(1);
		await expect(dialog.getByText("2026-12-13")).toHaveCount(0);
		await expect(dialog).toHaveAccessibleDescription(
			"Each point adds up all events and adapters of that day.",
		);
	});

	test("at 375 px «Updating…» shows on screen while new rows are on their way", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(PHONE);
		await openStats(page, api);
		const release = api.hold(STATS);
		const group = page.getByRole("group", { name: "Group by" });
		await group.getByRole("button", { name: "Adapter" }).click();
		const sign = page.getByText("Updating…");
		await expect(sign).toBeInViewport();
		await expect(frame(page)).toHaveAttribute("aria-busy", "true");
		release();
		await expect(sign).toHaveCount(0);
	});

	test("Try again keeps its row and focus while it runs, then shows the rows", async ({
		page,
		api,
	}) => {
		await signIn(page, api);
		api.set(STATS, { status: 400, body: {} });
		await page.goto("/stats");
		const tryAgain = page.getByRole("button", { name: "Try again" });
		await expect(tryAgain).toBeVisible();

		serveStats(api);
		const release = api.hold(STATS);
		await tryAgain.focus();
		await page.keyboard.press("Enter");
		await expect(frame(page).getByRole("alert")).toContainText("Trying again…");
		await expect(tryAgain).toBeFocused();
		await expect(tryAgain).toHaveAttribute("aria-disabled", "true");

		release();
		await expect(
			page.getByRole("cell", { name: "Ad failed to show" }),
		).toBeVisible();
		await expect(
			page.getByRole("heading", { name: "Statistics" }),
		).toBeFocused();
	});

	test("the edge shadow style is built and the table stays put when one choice is left", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(PHONE);
		await openStats(page, api);
		// Not proof that the shadow shows (screenshots are), but a missing utility gives "none"
		const background = await frame(page).evaluate(
			(el) => getComputedStyle(el).backgroundImage,
		);
		expect(background).toContain("radial-gradient");

		const before = await frame(page).boundingBox();
		const group = page.getByRole("group", { name: "Group by" });
		await group.getByRole("button", { name: "Day" }).click();
		await group.getByRole("button", { name: "Adapter" }).click();
		await expect(group.getByText("Keep at least one.")).toBeVisible();
		// The Chart reason shows on a phone too, in a line that was already there
		await expect(page.getByText("The chart needs Group by Day.")).toBeVisible();
		const after = await frame(page).boundingBox();
		expect(after?.y).toBe(before?.y);
	});
});

const EXPORT = "GET /api/analytics/stats/export";
const HTTP_UNAVAILABLE = 503;
const HTTP_UNAUTHORIZED = 401;
/** What the backend sends: BOM, CRLF, a Cyrillic and emoji cell. */
const CSV_FILE = Buffer.concat([
	Buffer.from([0xef, 0xbb, 0xbf]),
	Buffer.from(
		"day,event,adapter,count,wins,cpmAvg\r\n2026-12-13,bidWon,адаптер🙂,3,3,1.25",
		"utf8",
	),
]);
const CSV_TYPE = "text/csv; charset=utf-8";

function serveExport(api: ApiMock, rowLimitReached = "false"): void {
	api.set(EXPORT, {
		status: HTTP_OK,
		contentType: CSV_TYPE,
		headers: { "X-Row-Limit-Reached": rowLimitReached },
		body: CSV_FILE,
	});
}

/** «Copy CSV to clipboard» also contains «CSV»: Playwright matches names by substring. */
const csvButton = (page: Page) =>
	page.getByRole("button", { name: "CSV", exact: true });
const notice = (page: Page) =>
	page.locator("output").filter({ hasText: /CSV/ });

test.describe("Stats CSV export", () => {
	test("saves the backend's file byte for byte, named by the range on screen", async ({
		page,
		api,
	}) => {
		await openStats(page, api);
		serveExport(api);
		const request = page.waitForRequest((r) =>
			r.url().includes("/api/analytics/stats/export?"),
		);
		const download = page.waitForEvent("download");
		await csvButton(page).click();

		const params = new URL((await request).url()).searchParams;
		expect(params.get("groupBy")).toBe("day,event,adapter");
		expect(params.get("metrics")).toBe("count,wins,cpmAvg");
		expect(params.get("limit")).toBe("100");
		const file = await download;
		expect(file.suggestedFilename()).toBe(
			`stats_${params.get("from")}_${params.get("to")}.csv`,
		);
		const saved = await readFile(await file.path());
		expect(saved.equals(CSV_FILE)).toBe(true);
		await expect(page.getByText("CSV downloaded.")).toBeVisible();
	});

	test("says there may be more rows when the backend hit the limit", async ({
		page,
		api,
	}) => {
		await openStats(page, api);
		serveExport(api, "true");
		const download = page.waitForEvent("download");
		await csvButton(page).click();
		await download;
		await expect(
			page.getByText("CSV has the first 100 rows; there may be more."),
		).toBeVisible();
	});

	test("an outage saves no file and says so", async ({ page, api }) => {
		await openStats(page, api);
		api.set(EXPORT, {
			status: HTTP_UNAVAILABLE,
			body: { error: "Service Unavailable" },
		});
		let downloaded = false;
		page.on("download", () => {
			downloaded = true;
		});
		await csvButton(page).click();
		await expect(
			page.getByText(
				"CSV not downloaded: statistics are temporarily unavailable.",
			),
		).toBeVisible();
		expect(downloaded).toBe(false);
		await expect(csvButton(page)).not.toHaveAttribute("aria-disabled");
	});

	test("stays busy and focused while the file is prepared", async ({
		page,
		api,
	}) => {
		await openStats(page, api);
		serveExport(api);
		const release = api.hold(EXPORT);
		await csvButton(page).focus();
		await page.keyboard.press("Enter");
		await expect(page.getByText("Preparing the CSV…")).toBeVisible();
		await expect(csvButton(page)).toHaveAttribute("aria-disabled", "true");
		await expect(csvButton(page)).toBeFocused();
		// A second press while busy sends nothing
		await page.keyboard.press("Enter");

		const download = page.waitForEvent("download");
		release();
		await download;
		await expect(page.getByText("CSV downloaded.")).toBeVisible();
		await expect(csvButton(page)).not.toHaveAttribute("aria-disabled");
		expect(api.count(EXPORT)).toBe(1);
	});

	for (const size of [SMALL_PHONE, PHONE]) {
		test(`at ${size.width} px the longest notice moves neither the table nor its own first line`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openStats(page, api);
			api.set(EXPORT, {
				status: HTTP_UNAUTHORIZED,
				body: { error: "Unauthorized" },
			});
			const release = api.hold(EXPORT);
			const before = await frame(page).boundingBox();
			await csvButton(page).click();
			// One line while it is prepared, two once it fails: the text starts at the same place
			await expect(notice(page)).toHaveText("Preparing the CSV…");
			await expect(notice(page)).toHaveCount(1);
			const preparing = await notice(page).boundingBox();
			release();
			await expect(notice(page)).toHaveText(
				"CSV not downloaded: your session has expired. Please sign in again.",
			);
			const failed = await notice(page).boundingBox();
			expect(failed?.y).toBe(preparing?.y);
			const after = await frame(page).boundingBox();
			expect(after?.y).toBe(before?.y);
		});
	}
});
