import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { statsAnswer, statsAnswerFor } from "../src/test/statsAnswer";
import type { ApiMock } from "./fixtures";
import {
	expect,
	SAVED_VIEWS,
	SAVED_VIEWS_LIMIT,
	signIn,
	test,
} from "./fixtures";
import { USER } from "./mockData";

const STATS = "GET /api/analytics/stats";
const HTTP_OK = 200;
const SMALL_PHONE = { width: 320, height: 640 };
const PHONE = { width: 375, height: 740 };
/** The narrowest screen with a table; below it rows are cards. */
const SM_EDGE = { width: 640, height: 800 };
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
			body: statsAnswer([
				row("bidWon", "adtell", 2_147_483_647),
				row("adRenderFailed", "prebid", 1),
				row("pageLoad", "", 300),
			]),
		};
	});
}

async function openStats(page: Page, api: ApiMock): Promise<void> {
	await signIn(page, api);
	serveStats(api);
	await page.goto("/stats");
	await expect(shown(page, "Ad failed to show")).toBeVisible();
}

/** Scrolls `target` to the top of the screen, as a reader does before tapping its controls. */
async function scrollToTop(target: Locator): Promise<void> {
	await target.evaluate((el) => el.scrollIntoView({ block: "start" }));
}

const frame = (page: Page) =>
	page.getByRole("region", { name: "Statistics table" });
/** A value in the rows: a table cell, or a line of a card on a phone. */
const shown = (page: Page, text: string) =>
	frame(page).getByText(text, { exact: true });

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
	test("at 640 px the table scrolls in its own frame, by keyboard too", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(SM_EDGE);
		await openStats(page, api);
		await expect(page.getByRole("table")).toBeVisible();

		const { pageOverflow, frameOverflow } = await overflow(page);
		expect(pageOverflow).toBeLessThanOrEqual(0);
		expect(frameOverflow).toBeGreaterThan(0);

		await frame(page).focus();
		await page.keyboard.press("ArrowRight");
		await expect
			.poll(() => frame(page).evaluate((el) => el.scrollLeft))
			.toBeGreaterThan(0);
	});

	for (const size of [SMALL_PHONE, PHONE, { width: 639, height: 800 }]) {
		test(`at ${size.width} px rows are cards: six groups and the longest values fit, the list sorts them`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await signIn(page, api);
			const row = (creativeId: string, count: number) => ({
				day: "2026-12-13",
				hour: "2026-12-13T12:00Z",
				event: "adRenderFailed",
				adapter: "adtell",
				creativeId,
				cpm: 1000,
				count,
				wins: count,
				cpmAvg: 999.99,
			});
			// The backend's longest creative ID, with nowhere to break, and the largest exact number
			api.set(STATS, {
				status: HTTP_OK,
				body: statsAnswer([
					row("small", 1),
					row("W".repeat(128), Number.MAX_SAFE_INTEGER),
				]),
			});
			await page.goto("/stats");
			const group = page.getByRole("group", { name: "Group by" });
			for (const name of ["Hour", "Creative ID", "CPM"]) {
				await group.getByRole("button", { name, exact: true }).click();
			}
			const cards = frame(page).getByRole("listitem");
			// The last group pressed: the first two may come in an earlier answer
			await expect(cards.first()).toContainText("1000.00");
			await expect(cards).toHaveCount(2);
			await expect(page.getByRole("table")).toHaveCount(0);
			const { pageOverflow, frameOverflow } = await overflow(page);
			expect(pageOverflow).toBeLessThanOrEqual(0);
			expect(frameOverflow).toBeLessThanOrEqual(0);
			// Not only the frame: nothing inside a card is cut or runs over its neighbour
			expect(
				await cards.evaluateAll((items) =>
					items.flatMap((item) => {
						const right = item.getBoundingClientRect().right;
						return Array.from(item.querySelectorAll("dt, dd, span"))
							.filter((el) => {
								const range = document.createRange();
								range.selectNodeContents(el);
								const own = el.closest("dt, dd") ?? el;
								const text = range.getBoundingClientRect().right;
								return (
									text > right || text > own.getBoundingClientRect().right + 1
								);
							})
							.map((el) => el.textContent);
					}),
				),
			).toEqual([]);

			await expect(cards.first()).toContainText("small");
			await frame(page)
				.getByRole("combobox", { name: "Sort by" })
				.selectOption({ label: "Events" });
			await expect(cards.first()).toContainText("9,007,199,254,740,991");
		});
	}

	for (const size of [PHONE, DESKTOP]) {
		test(`at ${size.width} px the page goes from saved views to dates, filters, Group by, chart, rows`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openStats(page, api);
			const blocks = [
				page.getByRole("button", { name: "CSV", exact: true }),
				page.getByRole("button", { name: /^Events/, pressed: true }),
				page.getByRole("combobox", { name: "Saved views" }),
				page.getByRole("button", { name: /Dates \(UTC\)/ }),
				page.getByRole("combobox", { name: "Adapter" }),
				page.getByRole("group", { name: "Group by" }),
				page.getByRole("region", { name: "Day by day" }),
				frame(page),
				page.getByRole("combobox", { name: "Rows" }),
			];
			const handles = await Promise.all(blocks.map((b) => b.elementHandle()));
			// Measured in one go: the top ad slot may still move the page between two reads
			const places = await page.evaluate((elements) => {
				const all = Array.from(document.querySelectorAll("*"));
				return elements.map((el) => {
					if (!el) throw new Error("a block is missing");
					const { top, left } = el.getBoundingClientRect();
					// Keyboard order: how many elements stand before it in the document
					return { top, left, index: all.indexOf(el) };
				});
			}, handles);
			const byDocument = [...places].sort((a, b) => a.index - b.index);
			expect(byDocument).toEqual(places);
			// On a wide screen two blocks may share a line, the first one on the left
			for (const [i, place] of places.entries()) {
				const before = places[i - 1];
				if (before && Math.abs(place.top - before.top) < 1)
					expect(place.left).toBeGreaterThan(before.left);
				else if (before) expect(place.top).toBeGreaterThan(before.top);
			}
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

	test("filters by value change the table and the tiles together, and go into the file", async ({
		page,
		api,
	}) => {
		await signIn(page, api);
		// The server's own work, here only for the adapter: the file and the rows ask the same way
		api.set(STATS, (request) => {
			const adapter = new URL(request.url()).searchParams.get("adapter");
			const all = [
				{ event: "bidWon", adapter: "adtell", count: 7, wins: 7, cpmAvg: 2.6 },
				{ event: "noBid", adapter: "prebid", count: 30, wins: 0, cpmAvg: null },
			];
			return {
				status: HTTP_OK,
				body: statsAnswer(
					all.filter((r) => adapter === null || r.adapter === adapter),
				),
			};
		});
		serveExport(api);
		await page.goto("/stats");
		const events = page.getByRole("button", {
			name: /^Events/,
			pressed: true,
		});
		await expect(events).toContainText("37");

		await page
			.getByRole("combobox", { name: "Adapter" })
			.selectOption("AdTell ad");
		const from = page.getByRole("textbox", { name: "CPM from" });
		await from.fill("2,6");
		await page.getByRole("textbox", { name: "CPM to" }).fill("2.6");
		await page.keyboard.press("Enter");
		await expect(page.getByRole("cell", { name: "No bid" })).toHaveCount(0);
		await expect(page.getByRole("cell", { name: "Bid won" })).toBeVisible();
		await expect(events).not.toContainText("37");
		const asked = () => api.calls.filter((c) => c.startsWith(`${STATS}?`));
		await expect
			.poll(() => asked().at(-1) ?? "")
			.toContain("adapter=adtell&cpmMin=2.6&cpmMax=2.6");

		const request = page.waitForRequest((r) =>
			r.url().includes("/api/analytics/stats/export?"),
		);
		await csvButton(page).click();
		expect((await request).url()).toContain(
			"adapter=adtell&cpmMin=2.6&cpmMax=2.6",
		);
		await expect(page.getByText("CSV downloaded.")).toBeVisible();

		// A wrong price says so; that it asks for nothing is a unit test (the request would wait 400 ms)
		await from.fill("-1");
		await from.press("Enter");
		await expect(
			page.getByText(/^Not applied: «CPM from» must be/),
		).toBeVisible();
		await expect(from).toHaveAttribute("aria-invalid", "true");
	});

	for (const size of [SMALL_PHONE, PHONE, { width: 768, height: 1024 }]) {
		test(`at ${size.width} px the longest filter message moves nothing and fits`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openStats(page, api);
			const before = await frame(page).evaluate(
				(el) => el.getBoundingClientRect().top + window.scrollY,
			);
			const from = page.getByRole("textbox", { name: "CPM from" });
			await from.fill("abc");
			await page.getByRole("textbox", { name: "CPM to" }).fill("abc");
			await from.press("Enter");
			await expect(
				page.getByText(/^Not applied: «CPM from» and «CPM to» must be/),
			).toBeVisible();
			const after = await frame(page).evaluate(
				(el) => el.getBoundingClientRect().top + window.scrollY,
			);
			expect(after).toBe(before);
			expect((await overflow(page)).pageOverflow).toBeLessThanOrEqual(0);
		});
	}

	test("at 375 px «Updating…» is on screen and the old rows stay while new rows are on their way", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(PHONE);
		await openStats(page, api);
		const release = api.hold(STATS);
		const group = page.getByRole("group", { name: "Group by" });
		const adapter = group.getByRole("button", { name: "Adapter" });
		const before = await tableTop(page);
		await adapter.click();
		const sign = page.getByText("Updating…");
		await expect(sign).toBeVisible();
		await expect(sign).toBeInViewport();
		expect(await tableTop(page)).toBe(before);
		// The old rows stay, so the page keeps its height and the reader their place
		await expect(shown(page, "Ad failed to show")).toBeVisible();
		await expect(frame(page)).toHaveAttribute("aria-busy", "true");
		release();
		await expect(sign).toHaveCount(0);
	});

	test("at 375 px Next at row 1,000 loads the next thousand: old rows stay, the sign is beside the pager", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(PHONE);
		await signIn(page, api);
		const rows = Array.from({ length: 1001 }, (_, i) => ({
			day: "2026-12-13",
			event: "noBid",
			adapter: `row-${i + 1}`,
			count: 1,
			wins: 0,
			cpmAvg: null,
		}));
		api.set(STATS, (request) => ({
			status: HTTP_OK,
			body: statsAnswerFor(request.url(), rows),
		}));
		await page.goto("/stats");
		await expect(page.getByText("1–25 of 1,001")).toBeVisible();
		await page.getByRole("combobox", { name: "Rows" }).selectOption("500");
		const next = page.getByRole("button", { name: "Next page" });
		await next.click();
		await expect(page.getByText("501–1,000 of 1,001")).toBeVisible();
		await expect(shown(page, "row-1000")).toBeVisible();

		const release = api.hold(STATS);
		await next.click();
		await expect(page.getByText("Updating…")).toBeInViewport();
		await expect(next).toBeFocused();
		await expect(page.getByText("501–1,000 of 1,001")).toBeVisible();
		await expect(shown(page, "row-1000")).toBeVisible();
		release();
		await expect(page.getByText("1,001–1,001 of 1,001")).toBeVisible();
		await expect(shown(page, "row-1001")).toBeVisible();
		await expect(shown(page, "row-1000")).toHaveCount(0);
		await expect(page.getByText("Updating…")).toHaveCount(0);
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

	test("an answer of the wrong shape is an error with Try again, asked once, never an empty period", async ({
		page,
		api,
	}) => {
		await signIn(page, api);
		api.set(STATS, { status: HTTP_OK, body: {} });
		await page.goto("/stats");
		const alert = frame(page).getByRole("alert");
		await expect(alert).toContainText(
			"Statistics are temporarily unavailable.",
		);
		await expect(
			alert.getByRole("button", { name: "Try again", exact: true }),
		).toBeVisible();
		await expect(page.getByText("No data", { exact: true })).toHaveCount(0);
		expect(api.count(STATS)).toBe(1);
	});

	test("the edge shadow style is built and the table stays put when one choice is left", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(SM_EDGE);
		await openStats(page, api);
		// Not proof that the shadow shows (screenshots are), but a missing utility gives "none"
		const background = await frame(page).evaluate(
			(el) => getComputedStyle(el).backgroundImage,
		);
		expect(background).toContain("radial-gradient");

		const before = await tableTop(page);
		const group = page.getByRole("group", { name: "Group by" });
		await group.getByRole("button", { name: "Day" }).click();
		await group.getByRole("button", { name: "Adapter" }).click();
		await expect(group.getByText("Keep at least one.")).toBeVisible();
		expect(await tableTop(page)).toBe(before);
	});
});

const EXPORT = "GET /api/analytics/stats/export";
const HTTP_UNAVAILABLE = 503;
const HTTP_UNAUTHORIZED = 401;
const HTTP_BAD_REQUEST = 400;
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
/** Exact: «Please sign in again» also contains «sign in», and the header has its own Sign in. */
const exportSignIn = (page: Page) =>
	page
		.getByTestId("export-notice")
		.getByRole("button", { name: "Sign in", exact: true });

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
		expect(params.get("limit")).toBe("1000");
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
			page.getByText("CSV has the first 1,000 rows; there may be more."),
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
		await expect(exportSignIn(page)).toHaveCount(0);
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
		test(`at ${size.width} px the longest notice and its Sign in move neither the table nor its own first line`, async ({
			page,
			api,
		}) => {
			await longestNoticeKeepsPlace(page, api, size);
		});
	}
});

// A touch screen gives text buttons 44 px: the Sign in inside the sentence must not get them
test.describe("Stats CSV export on touch", () => {
	test.use({ hasTouch: true, isMobile: true });
	for (const size of [SMALL_PHONE, PHONE]) {
		test(`at ${size.width} px the longest notice and its Sign in move neither the table nor its own first line`, async ({
			page,
			api,
		}) => {
			await longestNoticeKeepsPlace(page, api, size);
		});
	}
});

/** The 401 notice wraps to two lines on a phone and ends with Sign in, inside the reserved space. */
async function longestNoticeKeepsPlace(
	page: Page,
	api: ApiMock,
	size: { width: number; height: number },
): Promise<void> {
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
	await expect(exportSignIn(page)).toBeVisible();
	const failed = await notice(page).boundingBox();
	expect(failed?.y).toBe(preparing?.y);
	const after = await frame(page).boundingBox();
	expect(after?.y).toBe(before?.y);
}

const LIST_VIEWS = `GET ${SAVED_VIEWS}`;
const ADD_VIEW = `POST ${SAVED_VIEWS}`;
const TABLET = { width: 768, height: 1024 };
const LAPTOP = { width: 1024, height: 768 };
const ALL_METRICS = ["count", "wins", "cpmAvg"];
const ALL_GROUPS = ["day", "event", "adapter"];
/** Every text the closed select can show in place of a view name. */
const VIEW_PLACEHOLDERS = ["Load a view", "Loading views…", "No views yet"];

const savedViews = (page: Page) => page.getByTestId("saved-views");
const viewSelect = (page: Page) =>
	savedViews(page).getByRole("combobox", { name: "Saved views" });
const viewName = (page: Page) =>
	savedViews(page).getByRole("textbox", { name: "New view name" });
const saveButton = (page: Page) =>
	savedViews(page).getByRole("button", { name: "Save", exact: true });
const deleteButton = (page: Page) =>
	savedViews(page).getByRole("button", { name: /^Delete view/ });
const viewsNotice = (page: Page) => savedViews(page).getByRole("status");

const LIMIT_TEXT =
	"You have reached the limit of saved views. Delete one to add another.";
/** The longest name the backend takes (60), in the widest letter. */
const LONGEST_NAME = "W".repeat(60);

/** Statistics with the account's views loaded: until then Save does nothing. */
async function openViews(page: Page, api: ApiMock): Promise<void> {
	await openStats(page, api);
	await expect(viewSelect(page)).toBeEnabled();
	await expect(saveButton(page)).not.toHaveAttribute("aria-disabled");
}

/** The table's top in the document, so a scroll does not count as a move. */
const tableTop = (page: Page) =>
	frame(page).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);

test.describe("Stats saved views", () => {
	test("Save adds a view with the Group by and metrics on screen", async ({
		page,
		api,
	}) => {
		await openViews(page, api);
		const group = page.getByRole("group", { name: "Group by" });
		await group.getByRole("button", { name: "Adapter" }).click();
		await viewName(page).fill("  Weekly  ");
		const request = page.waitForRequest(
			(r) => r.method() === "POST" && r.url().endsWith(SAVED_VIEWS),
		);
		await saveButton(page).click();

		expect((await request).postDataJSON()).toEqual({
			name: "Weekly",
			groupBy: ["day", "event"],
			metrics: ALL_METRICS,
		});
		await expect(viewsNotice(page)).toHaveText('View "Weekly" saved.');
		await expect(viewSelect(page)).toHaveValue("view-1");
		expect(api.savedViews).toHaveLength(1);
	});

	test("Save with a taken name, case and spaces aside, saves over that view", async ({
		page,
		api,
	}) => {
		api.addSavedView({ name: "Weekly", groupBy: ["day"], metrics: ["count"] });
		await openViews(page, api);
		await viewName(page).fill(" weekly ");
		await saveButton(page).click();

		await expect(viewsNotice(page)).toHaveText('View "weekly" updated.');
		expect(api.count(`PUT ${SAVED_VIEWS}/view-1`)).toBe(1);
		expect(api.count(ADD_VIEW)).toBe(0);
		expect(api.savedViews).toEqual([
			expect.objectContaining({
				id: "view-1",
				name: "weekly",
				groupBy: ALL_GROUPS,
				metrics: ALL_METRICS,
			}),
		]);
	});

	test("Load applies a view, and Delete removes it with no content type", async ({
		page,
		api,
	}) => {
		api.addSavedView({
			name: "Days only",
			groupBy: ["day"],
			metrics: ["count"],
		});
		await openViews(page, api);
		await viewSelect(page).selectOption({ label: "Days only" });
		await expect
			.poll(() => api.calls.filter((c) => c.startsWith(STATS)).at(-1) ?? "")
			.toContain("groupBy=day&");
		// The view's columns only: Day, and the count metric
		await expect(page.getByRole("columnheader")).toHaveText([
			"Day (UTC)",
			"Events",
		]);
		await expect(viewName(page)).toHaveValue("Days only");

		const remove = deleteButton(page);
		await expect(remove).toHaveAccessibleName('Delete view "Days only"');
		const request = page.waitForRequest((r) => r.method() === "DELETE");
		await remove.click();
		expect((await request).headers()["content-type"]).toBeUndefined();
		await expect(viewsNotice(page)).toHaveText('View "Days only" deleted.');
		expect(api.savedViews).toEqual([]);
		await expect(viewSelect(page)).toHaveValue("");
		await expect(viewSelect(page).locator("option")).toHaveText([
			"No views yet",
		]);
	});

	test("at 375 px a tap on Delete with no view loaded says why and sends nothing", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(PHONE);
		await openViews(page, api);
		const remove = deleteButton(page);
		await expect(remove).toHaveAttribute("aria-disabled", "true");
		// The top banner pushes Saved views below the first screen: the reader scrolls to it first
		await scrollToTop(savedViews(page));
		// A tap neither hovers nor focuses: only the press itself
		await remove.dispatchEvent("click");
		const hint = savedViews(page).getByText("Load a view to delete it.");
		await expect(hint).toBeInViewport();
		await expect(remove).toHaveAccessibleDescription(
			"Load a view to delete it.",
		);
		expect(api.calls.some((c) => c.startsWith("DELETE "))).toBe(false);
	});

	test("at 320 px a full account gets our own limit text, not cut", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(SMALL_PHONE);
		for (let i = 1; i <= SAVED_VIEWS_LIMIT; i++) {
			api.addSavedView({ name: `View ${i}`, groupBy: ["day"], metrics: [] });
		}
		await openViews(page, api);
		await viewName(page).fill("One more");
		await saveButton(page).click();
		await expect(viewsNotice(page)).toHaveText(LIMIT_TEXT);
		// The line shows two rows at most: an error must fit them whole
		const cut = await viewsNotice(page).evaluate(
			(el) => el.scrollHeight > el.clientHeight,
		);
		expect(cut).toBe(false);
		expect(api.savedViews).toHaveLength(SAVED_VIEWS_LIMIT);
	});

	test("a full account: Delete keeps the typed name, and Save then adds it", async ({
		page,
		api,
	}) => {
		for (let i = 1; i <= SAVED_VIEWS_LIMIT; i++) {
			api.addSavedView({ name: `View ${i}`, groupBy: ["day"], metrics: [] });
		}
		const wanted = "Q4 plan";
		await openViews(page, api);
		await viewSelect(page).selectOption({ label: "View 1" });
		await viewName(page).fill(wanted);
		await saveButton(page).click();
		await expect(viewsNotice(page)).toHaveText(LIMIT_TEXT);

		await deleteButton(page).click();
		await expect(viewsNotice(page)).toHaveText('View "View 1" deleted.');
		// The name typed for the new view survives the delete
		await expect(viewName(page)).toHaveValue(wanted);

		await saveButton(page).click();
		await expect(viewsNotice(page)).toHaveText(`View "${wanted}" saved.`);
		expect(api.savedViews).toHaveLength(SAVED_VIEWS_LIMIT);
		expect(api.savedViews.map((v) => v.name)).toContain(wanted);
		expect(api.savedViews.map((v) => v.name)).not.toContain("View 1");
	});

	test("a failed list says so, and Try again loads the views", async ({
		page,
		api,
	}) => {
		const list = api.get(LIST_VIEWS);
		if (!list) throw new Error(`No mock: ${LIST_VIEWS}`);
		api.set(LIST_VIEWS, { status: 400, body: { error: "Bad Request" } });
		api.addSavedView({ name: "Weekly", groupBy: ["day"], metrics: ["count"] });
		await openStats(page, api);
		await expect(
			savedViews(page).getByText("Could not load saved views.", {
				exact: true,
			}),
		).toBeVisible();
		await expect(saveButton(page)).toHaveAttribute("aria-disabled", "true");

		api.set(LIST_VIEWS, list);
		const release = api.hold(LIST_VIEWS);
		const tryAgain = savedViews(page).getByRole("button", {
			name: "Try again",
		});
		await tryAgain.click();
		// With no list yet the query is pending again: the select says it is loading
		await expect(viewSelect(page).locator("option").first()).toHaveText(
			"Loading views…",
		);
		release();
		await expect(viewSelect(page).locator("option")).toHaveText([
			"Load a view",
			"Weekly",
		]);
		await expect(tryAgain).toHaveCount(0);
		await expect(saveButton(page)).not.toHaveAttribute("aria-disabled");
	});

	for (const size of [SMALL_PHONE, PHONE, TABLET, LAPTOP, DESKTOP]) {
		test(`at ${size.width} px the select shows its whole placeholder`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openViews(page, api);
			// Measured in one go: the top ad slot may still move the page between two reads
			const fit = await viewSelect(page).evaluate((select, texts) => {
				const style = getComputedStyle(select);
				const context = document.createElement("canvas").getContext("2d");
				if (!context) throw new Error("no canvas");
				context.font = style.font;
				const room =
					select.clientWidth -
					Number.parseFloat(style.paddingLeft) -
					Number.parseFloat(style.paddingRight);
				const widest = Math.max(
					...texts.map((t) => context.measureText(t).width),
				);
				return { room, widest };
			}, VIEW_PLACEHOLDERS);
			expect(fit.widest).toBeLessThanOrEqual(fit.room);
		});
	}

	for (const [size, stacked] of [
		[SMALL_PHONE, true],
		[PHONE, true],
		[SM_EDGE, false],
		[TABLET, false],
	] as const) {
		test(`at ${size.width} px the name field is ${stacked ? "below" : "beside"} the select`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openViews(page, api);
			const boxes = await savedViews(page).evaluate((block) => {
				const box = (selector: string) => {
					const el = block.querySelector(selector);
					if (!el) throw new Error(`no ${selector}`);
					const r = el.getBoundingClientRect();
					return { top: r.top, bottom: r.bottom, right: r.right, left: r.left };
				};
				return { select: box("select"), name: box("input") };
			});
			if (stacked) {
				expect(boxes.name.top).toBeGreaterThanOrEqual(boxes.select.bottom);
			} else {
				expect(boxes.name.bottom).toBeCloseTo(boxes.select.bottom, 0);
				expect(boxes.name.left).toBeGreaterThan(boxes.select.right);
			}
		});
	}

	for (const size of [PHONE, SM_EDGE, TABLET, LAPTOP, DESKTOP]) {
		test(`at ${size.width} px the longest views line does not move the table`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openViews(page, api);
			const before = await tableTop(page);
			await viewName(page).fill(LONGEST_NAME);
			await saveButton(page).click();
			await expect(viewsNotice(page)).toHaveText(
				`View "${LONGEST_NAME}" saved.`,
			);
			expect(await tableTop(page)).toBe(before);
			// The name wraps inside the line rather than running past its edge
			const sideways = await viewsNotice(page).evaluate(
				(el) => el.scrollWidth - el.clientWidth,
			);
			expect(sideways).toBeLessThanOrEqual(0);
		});
	}
});

const STATS_ROWS = {
	status: HTTP_OK,
	body: statsAnswer([{ event: "bidWon", count: 1, wins: 1, cpmAvg: 1.25 }]),
};
const UNAUTHORIZED = {
	status: HTTP_UNAUTHORIZED,
	body: { error: "Unauthorized" },
};
const SESSION_TEXT = "Your session has expired. Please sign in again.";
const RANGE_TEXT = "Check the dates (up to 90 days) and the filters.";
/** Exact: «Please sign in again» also contains «sign in». */
const signInIn = (scope: Locator) =>
	scope.getByRole("button", { name: "Sign in", exact: true });

/** Box edges are fractions of a pixel: allow for rounding. */
const SUBPIXEL = 1;
/** A sideways scroll of the table frame, as a reader on a phone makes to see more columns. */
const SCROLLED_PX = 120;

/** The element lies inside the part of the table frame on screen, so no scrolling is needed. */
async function expectInFrame(page: Page, target: Locator): Promise<void> {
	const box = await target.boundingBox();
	const frameBox = await frame(page).boundingBox();
	if (!box || !frameBox) throw new Error("no box");
	expect(box.x).toBeGreaterThanOrEqual(frameBox.x - SUBPIXEL);
	expect(box.x + box.width).toBeLessThanOrEqual(
		frameBox.x + frameBox.width + SUBPIXEL,
	);
}

test.describe("Stats after the session ended", () => {
	test("the table and Saved views offer Sign in; signing in brings the reader back to Statistics", async ({
		page,
		api,
	}) => {
		await signIn(page, api);
		api.set(STATS, UNAUTHORIZED);
		api.set(LIST_VIEWS, UNAUTHORIZED);
		await page.goto("/stats");

		const alert = frame(page).getByRole("alert");
		await expect(alert).toContainText(SESSION_TEXT);
		await expect(signInIn(alert)).toBeVisible();
		await expect(
			alert.getByRole("button", { name: "Try again", exact: true }),
		).toHaveCount(0);
		await expect(savedViews(page)).toContainText(SESSION_TEXT);
		await expect(signInIn(savedViews(page))).toBeVisible();
		await expect(
			savedViews(page).getByRole("button", { name: "Try again", exact: true }),
		).toHaveCount(0);

		// The backend takes the new session
		api.set(STATS, STATS_ROWS);
		api.set(LIST_VIEWS, { status: HTTP_OK, body: { items: [] } });
		await signInIn(alert).click();
		await expect(page).toHaveURL("/login");
		// Through the form, as the reader does: a new page load would lose where they came from
		const main = page.getByRole("main");
		await main.getByLabel("Email", { exact: true }).fill(USER.email);
		await main.getByLabel("Password", { exact: true }).fill("Correct-horse-1");
		await signInIn(main).click();

		await expect(page).toHaveURL("/stats");
		await expect(
			frame(page).getByRole("cell", { name: "Bid won" }),
		).toBeVisible();
		await expect(page.getByText(SESSION_TEXT)).toHaveCount(0);
	});

	for (const size of [SMALL_PHONE, PHONE, SM_EDGE]) {
		for (const { status, button, message } of [
			{ status: UNAUTHORIZED, button: "Sign in", message: SESSION_TEXT },
			// A 400 is not retried, so «Try again» shows at once
			{
				status: { status: HTTP_BAD_REQUEST, body: {} },
				button: "Try again",
				message: RANGE_TEXT,
			},
		]) {
			test(`at ${size.width} px the table's ${button} and its message are in view without scrolling the table`, async ({
				page,
				api,
			}) => {
				await page.setViewportSize(size);
				await signIn(page, api);
				api.set(STATS, status);
				await page.goto("/stats");

				const alert = frame(page).getByRole("alert");
				const action = alert.getByRole("button", { name: button, exact: true });
				await expect(action).toBeVisible();
				const text = alert.getByText(message, { exact: true });
				expect(await frame(page).evaluate((el) => el.scrollLeft)).toBe(0);
				await expectInFrame(page, action);
				await expectInFrame(page, text);

				// Cards have nothing to scroll sideways
				if (size !== SM_EDGE) {
					expect((await overflow(page)).frameOverflow).toBeLessThanOrEqual(0);
					return;
				}
				// Enough columns to make the table wider than its frame
				const group = page.getByRole("group", { name: "Group by" });
				for (const name of ["Hour", "Creative ID", "CPM"]) {
					await group.getByRole("button", { name, exact: true }).click();
				}
				await expect(
					page.getByRole("columnheader", { name: /^Hour/ }),
				).toBeVisible();
				await expect(action).toBeVisible();
				// It stays in view while the reader scrolls the table sideways
				await frame(page).evaluate((el, px) => {
					el.scrollLeft = px;
				}, SCROLLED_PX);
				expect(await frame(page).evaluate((el) => el.scrollLeft)).toBe(
					SCROLLED_PX,
				);
				await expectInFrame(page, action);
				await expectInFrame(page, text);
			});
		}
	}

	for (const size of [SMALL_PHONE, PHONE, DESKTOP]) {
		test(`at ${size.width} px a save that finds the session gone offers Sign in and keeps the table in place`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openViews(page, api);
			api.set(ADD_VIEW, UNAUTHORIZED);
			const before = await tableTop(page);
			await viewName(page).fill("Weekly");
			await saveButton(page).click();

			await expect(viewsNotice(page)).toHaveText(SESSION_TEXT);
			await expect(signInIn(savedViews(page))).toHaveCount(1);
			await expect(signInIn(viewsNotice(page))).toHaveCount(0);
			expect(await tableTop(page)).toBe(before);
		});
	}
});
