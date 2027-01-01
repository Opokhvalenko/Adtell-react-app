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
/** Between the two phones, as many Android phones are. */
const ANDROID_PHONE = { width: 360, height: 740 };
const TABLET = { width: 768, height: 1024 };
/** The widest screen that still counts as a phone. */
const PHONE_EDGE = { width: 639, height: 800 };
/** The narrowest screen with a table; below it rows are cards. */
const SM_EDGE = { width: 640, height: 800 };
const DESKTOP = { width: 1280, height: 800 };
/** The table scrolls inside this share of the screen height. */
const TABLE_MAX_SHARE = 0.8;
/** The smallest target for a mouse (WCAG 2.5.8). */
const MOUSE_TARGET_PX = 24;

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

const filtersButton = (page: Page) =>
	page.getByRole("button", { name: /^Filters/ });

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

		const card = frame(page).locator("..");
		await expect(card).toHaveCSS("outline-style", "none");
		await frame(page).focus();
		await page.keyboard.press("ArrowRight");
		await expect(card).toHaveCSS("outline-style", "solid");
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
						return Array.from(
							item.querySelectorAll("dt:not(.sr-only), dd, span"),
						)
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
		test(`at ${size.width} px the page goes from dates to totals, chart, saved views, filters, choices, rows`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openStats(page, api);
			const isPhone = size === PHONE;
			if (isPhone) await filtersButton(page).click();
			const blocks = [
				page.getByRole("button", { name: "CSV", exact: true }),
				page.getByRole("button", { name: /Dates \(UTC\)/ }),
				page.getByRole("list", { name: "Totals" }),
				page.getByRole("region", { name: "Day by day" }),
				page.getByRole("combobox", { name: "Saved views" }),
				...(isPhone ? [filtersButton(page)] : []),
				page.getByRole("combobox", { name: "Adapter" }),
				page.getByRole("group", { name: "Group by" }),
				page.getByRole("group", { name: "Columns" }),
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

	for (const size of [PHONE, DESKTOP]) {
		test(`at ${size.width} px the newest day comes first`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await signIn(page, api);
			const row = { event: "bidWon", adapter: "adtell", wins: 1, cpmAvg: 1 };
			api.set(STATS, {
				status: HTTP_OK,
				body: statsAnswer([
					{ ...row, day: "2026-12-12", count: 1 },
					{ ...row, day: "2026-12-13", count: 2 },
				]),
			});
			await page.goto("/stats");
			const days = frame(page).getByText(/^1[23] Dec 2026$/);
			await expect(days).toHaveText(["13 Dec 2026", "12 Dec 2026"]);
		});
	}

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

	test("filters by value change the table and the totals together, and go into the file", async ({
		page,
		api,
	}) => {
		await signIn(page, api);
		// The server's own work, here only for the adapter: the file and the rows ask the same way
		api.set(STATS, (request) => {
			const adapter = new URL(request.url()).searchParams.get("adapter");
			const all = [
				{ event: "bidWon", adapter: "adtell", count: 7, wins: 7, cpmAvg: 2.6 },
				{
					event: "noBid",
					adapter: "prebid",
					count: 30,
					bids: 30,
					wins: 0,
					cpmAvg: null,
				},
			];
			return {
				status: HTTP_OK,
				body: statsAnswer(
					all.filter((r) => adapter === null || r.adapter === adapter),
				),
			};
		});
		await page.goto("/stats");
		const totals = page.getByRole("list", { name: "Totals" });
		const bids = totals.getByRole("listitem").filter({ hasText: "Bids" });
		await expect(bids).toContainText("37");

		await page
			.getByRole("combobox", { name: "Adapter" })
			.selectOption("AdTell ad");
		const from = page.getByRole("textbox", { name: "CPM from" });
		await from.fill("2,6");
		await page.getByRole("textbox", { name: "CPM to" }).fill("2.6");
		await page.keyboard.press("Enter");
		await expect(page.getByRole("cell", { name: "No bid" })).toHaveCount(0);
		await expect(page.getByRole("cell", { name: "Bid won" })).toBeVisible();
		await expect(bids).not.toContainText("37");
		const asked = () => api.calls.filter((c) => c.startsWith(`${STATS}?`));
		await expect
			.poll(() => asked().at(-1) ?? "")
			.toContain("adapter=adtell&cpmMin=2.6&cpmMax=2.6");

		const download = page.waitForEvent("download");
		await csvButton(page).click();
		const text = await readFile(await (await download).path(), "utf8");
		expect(text).toContain("Bid won,AdTell ad,7,7,7,2.60,0.018");
		expect(text).not.toContain("No bid");
		await expect(page.getByText("CSV downloaded.")).toBeVisible();

		// A wrong price says so; that it asks for nothing is a unit test (the request would wait 400 ms)
		await from.fill("-1");
		await from.press("Enter");
		await expect(
			page.getByText(/^Not applied: «CPM from» must be/),
		).toBeVisible();
		await expect(from).toHaveAttribute("aria-invalid", "true");
	});

	for (const size of [SMALL_PHONE, PHONE, TABLET]) {
		test(`at ${size.width} px the longest filter message moves nothing and fits`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openStats(page, api);
			if (size !== TABLET) await filtersButton(page).click();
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

	for (const size of [SMALL_PHONE, PHONE, PHONE_EDGE]) {
		test(`at ${size.width} px the filters stand behind one button that counts them`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openStats(page, api);
			const button = filtersButton(page);
			// By the label's text: a hidden field has no role to be found by
			const label = page.locator("label");
			const adapter = label.filter({ hasText: /^Adapter/ }).locator("select");
			const from = label.filter({ hasText: /^CPM from/ }).locator("input");
			await expect(button).toHaveText("Filters");
			for (const field of [adapter, from]) {
				await expect(field).toHaveCount(1);
				await expect(field).toBeHidden();
			}
			// Closed fields are no stops of the Tab key: the next one is in Group by
			await button.focus();
			await page.keyboard.press("Tab");
			await expect(
				page
					.getByRole("group", { name: "Group by" })
					.getByRole("button")
					.first(),
			).toBeFocused();

			await button.press("Enter");
			await expect(button).toBeFocused();
			await expect(button).toHaveAttribute("aria-expanded", "true");
			await expect(from).toBeVisible();
			expect((await overflow(page)).pageOverflow).toBeLessThanOrEqual(0);
			await adapter.selectOption({ label: "AdTell ad" });
			await from.fill("0");
			await button.click();
			await expect(button).toHaveText("Filters (2)");
			await expect(adapter).toBeHidden();
		});
	}

	test("a phone turned on its side shows the filters without the button and loses no text", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(PHONE);
		await openStats(page, api);
		await filtersButton(page).click();
		const id = page.getByRole("textbox", { name: "Creative ID" });
		await id.fill("42");
		await filtersButton(page).click();
		await expect(id).toBeHidden();
		await page.setViewportSize(SM_EDGE);
		await expect(filtersButton(page)).toBeHidden();
		await expect(id).toHaveValue("42");
		for (const field of [
			page.getByRole("combobox", { name: "Event" }),
			page.getByRole("combobox", { name: "Adapter" }),
			id,
			page.getByRole("textbox", { name: "CPM from" }),
			page.getByRole("textbox", { name: "CPM to" }),
		])
			await expect(field).toBeVisible();
	});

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
		// Another one stands above the totals, for a change of the dates
		const sign = group.getByText("Updating…");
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
		await expect(
			page.getByText("1–10 of 1,001", { exact: true }),
		).toBeVisible();
		await page.getByRole("combobox", { name: "Rows" }).selectOption("500");
		const next = page.getByRole("button", { name: "Next page" });
		await next.click();
		await expect(
			page.getByText("501–1,000 of 1,001", { exact: true }),
		).toBeVisible();
		await expect(shown(page, "row-1000")).toBeVisible();

		const release = api.hold(STATS);
		await next.click();
		await expect(page.getByText("Updating…")).toBeInViewport();
		await expect(next).toBeFocused();
		await expect(
			page.getByText("501–1,000 of 1,001", { exact: true }),
		).toBeVisible();
		await expect(shown(page, "row-1000")).toBeVisible();
		release();
		await expect(
			page.getByText("1,001–1,001 of 1,001", { exact: true }),
		).toBeVisible();
		await expect(shown(page, "row-1001")).toBeVisible();
		await expect(shown(page, "row-1000")).toHaveCount(0);
		await expect(page.getByText("Updating…")).toHaveCount(0);
	});

	for (const button of ["Last 7 days", "Apply", "Cancel"]) {
		test(`at 375 px «${button}» in the calendar gives focus to the date button, below the page header`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(PHONE);
			await openStats(page, api);
			const dates = page.getByRole("button", { name: /^Dates \(UTC\)/ });
			await dates.press("Enter");
			const calendar = page.getByRole("dialog", { name: "Choose date range" });
			const pressed = calendar.getByRole("button", {
				name: button,
				exact: true,
			});
			// Scrolled down to the calendar's buttons, the date button is behind the sticky header
			await dates.evaluate((el) =>
				window.scrollBy(0, el.getBoundingClientRect().top),
			);
			await pressed.press("Enter");

			await expect(calendar).toHaveCount(0);
			await expect(dates).toBeFocused();
			const header = await page.getByRole("banner").boundingBox();
			const box = await dates.boundingBox();
			expect(box?.y).toBeGreaterThanOrEqual(
				(header?.y ?? 0) + (header?.height ?? Number.POSITIVE_INFINITY),
			);
		});
	}

	test("Try again keeps its row and focus while it runs, then shows the rows", async ({
		page,
		api,
	}) => {
		await signIn(page, api);
		api.set(STATS, { status: 400, body: {} });
		await page.goto("/stats");
		const tryAgain = frame(page).getByRole("button", { name: "Try again" });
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
			frame(page).getByRole("button", { name: "Try again", exact: true }),
		).toBeVisible();
		await expect(page.getByText("No data", { exact: true })).toHaveCount(0);
		expect(api.count(STATS)).toBe(1);
	});

	for (const size of [SM_EDGE, DESKTOP]) {
		test(`at ${size.width} px the header stays above the scrolled rows, and new rows start from the first`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await signIn(page, api);
			const rows = Array.from({ length: 60 }, (_, i) => ({
				day: "2026-12-13",
				event: "bidWon",
				adapter: `adapter-${i + 1}`,
				count: 100 - i,
				wins: 1,
				cpmAvg: 1,
			}));
			api.set(STATS, { status: HTTP_OK, body: statsAnswer(rows) });
			await page.goto("/stats");
			await expect(shown(page, "adapter-1")).toBeVisible();

			const table = await frame(page).boundingBox();
			expect(table?.height).toBeLessThanOrEqual(size.height * TABLE_MAX_SHARE);
			const scrollTop = () => frame(page).evaluate((el) => el.scrollTop);
			const toLastRow = async () => {
				await frame(page).evaluate((el) => {
					el.scrollTop = el.scrollHeight;
				});
				expect(await scrollTop()).toBeGreaterThan(0);
			};
			await scrollToTop(frame(page).locator(".."));
			await toLastRow();
			await expect(shown(page, "adapter-25")).toBeInViewport();

			const headers = frame(page).getByRole("columnheader");
			await expect(headers).toHaveCount(8);
			const looks = await headers.evaluateAll((cells) =>
				cells.map((cell) => {
					const box = cell.getBoundingClientRect();
					const area = cell.closest("section")?.getBoundingClientRect();
					const canvas = document.createElement("canvas").getContext("2d");
					if (!area || !canvas) throw new Error("no frame");
					canvas.fillStyle = getComputedStyle(cell).backgroundColor;
					canvas.fillRect(0, 0, 1, 1);
					return {
						fromTop: Math.round(box.top - area.top),
						// Rows pass under it, so nothing may shine through
						alpha: canvas.getImageData(0, 0, 1, 1).data[3],
					};
				}),
			);
			for (const look of looks)
				expect(look).toEqual({ fromTop: 0, alpha: 255 });
			// On top of the rows, not under them: the button takes a real click
			const sortEvents = headers
				.filter({ hasText: /^Events/ })
				.getByRole("button");
			await sortEvents.click();
			await expect.poll(scrollTop).toBe(0);

			await toLastRow();
			await page.getByRole("button", { name: "Next page" }).click();
			await expect(shown(page, "adapter-26")).toBeVisible();
			expect(await scrollTop()).toBe(0);
		});
	}

	test("at 768 px every table header is one line in its own letter case", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(TABLET);
		await signIn(page, api);
		const row = { day: "2026-12-13", event: "adRenderFailed" };
		api.set(STATS, {
			status: HTTP_OK,
			body: statsAnswer([
				{ ...row, adapter: "adtell", count: 99_999, wins: 99_999, cpmAvg: 10 },
			]),
		});
		await page.goto("/stats");
		const headers = frame(page).getByRole("columnheader");
		await expect(headers).toHaveCount(8);
		// `useInnerText`: as drawn, so an upper-case style would show here
		await expect(headers).toHaveText(
			[
				"Day (UTC)",
				"Event",
				"Adapter",
				"Events",
				"Bids",
				"Wins",
				"eCPM, USD",
				"Revenue, USD",
			],
			{ useInnerText: true },
		);
		const lines = await headers.getByRole("button").evaluateAll((buttons) =>
			buttons.map((button) => {
				const range = document.createRange();
				range.selectNodeContents(button.firstChild ?? button);
				return range.getClientRects().length;
			}),
		);
		expect(lines).toEqual(Array(8).fill(1));
		expect((await overflow(page)).frameOverflow).toBeLessThanOrEqual(0);
	});

	test("at 1280 px the header's sort buttons are at least 24 px for a mouse", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(DESKTOP);
		await openStats(page, api);
		const buttons = frame(page).getByRole("columnheader").getByRole("button");
		await expect(buttons).toHaveCount(8);
		for (const button of await buttons.all()) {
			const box = await button.boundingBox();
			expect(box?.width).toBeGreaterThanOrEqual(MOUSE_TARGET_PX);
			expect(box?.height).toBeGreaterThanOrEqual(MOUSE_TARGET_PX);
		}
	});

	for (const size of [SMALL_PHONE, ANDROID_PHONE, PHONE, SM_EDGE]) {
		test(`at ${size.width} px a total cuts nothing and keeps its place when its column goes`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openStats(page, api);
			const totals = page.getByRole("list", { name: "Totals" });
			await expect(totals.getByText("2.1B").first()).toBeVisible();
			const cut = await totals
				.locator("span")
				.evaluateAll((spans) =>
					spans
						.filter(
							(el) =>
								el.scrollWidth > el.clientWidth + 1 ||
								el.scrollHeight > el.clientHeight + 1,
						)
						.map((el) => el.textContent),
				);
			expect(cut).toEqual([]);
			const places = () =>
				page.evaluate(() => {
					const list = document.querySelector('ul[aria-label="Totals"]');
					const { top = 0, height = 0 } = list?.getBoundingClientRect() ?? {};
					return { top: top + window.scrollY, height };
				});
			const before = await places();
			const columns = page.getByRole("group", { name: "Columns" });
			for (const button of await columns.getByRole("button").all()) {
				await button.click();
				await expect(button).toHaveAttribute("aria-pressed", "false");
			}
			await expect(totals.getByText("2.1B").first()).toBeVisible();
			expect(await places()).toEqual(before);
		});
	}

	test("at 320 px the longest numbers a tile shows in full fit", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(SMALL_PHONE);
		await signIn(page, api);
		const row = { event: "bidWon", adapter: "adtell", day: "2026-12-13" };
		api.set(STATS, {
			status: HTTP_OK,
			body: statsAnswer([
				{ ...row, count: 999_999, wins: 999_999, cpmAvg: 1000 },
			]),
		});
		await page.goto("/stats");
		const tiles = page.getByRole("list", { name: "Totals" });
		await expect(tiles.getByText("1000.00")).toBeVisible();
		for (const text of ["999,999", "1000.00"]) {
			for (const value of await tiles.getByText(text).all()) {
				const cutBy = await value.evaluate(
					(el) => el.scrollWidth - el.clientWidth,
				);
				expect(cutBy).toBe(0);
			}
		}
	});

	test("at 1280 px old rows keep their scroll until rows of the new filter come", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(DESKTOP);
		await signIn(page, api);
		const rows = Array.from({ length: 25 }, (_, i) => ({
			day: "2026-12-13",
			event: "bidWon",
			adapter: `adapter-${i + 1}`,
			count: 1,
			wins: 1,
			cpmAvg: 1,
		}));
		api.set(STATS, { status: HTTP_OK, body: statsAnswer(rows) });
		await page.goto("/stats");
		await expect(shown(page, "adapter-1")).toBeVisible();
		const scrollTop = () => frame(page).evaluate((el) => el.scrollTop);
		await frame(page).evaluate((el) => {
			el.scrollTop = el.scrollHeight;
		});
		const place = await scrollTop();
		expect(place).toBeGreaterThan(0);

		const release = api.hold(STATS);
		const request = page.waitForRequest((r) => r.url().includes("event="));
		await page
			.getByRole("combobox", { name: "Event" })
			.selectOption({ label: "Bid won" });
		await request;
		await expect(frame(page)).toHaveAttribute("aria-busy", "true");
		expect(await scrollTop()).toBe(place);
		release();
		await expect(frame(page)).not.toHaveAttribute("aria-busy");
		expect(await scrollTop()).toBe(0);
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
		expect(background).toContain("linear-gradient");

		const before = await tableTop(page);
		const group = page.getByRole("group", { name: "Group by" });
		await group.getByRole("button", { name: "Day" }).click();
		await group.getByRole("button", { name: "Adapter" }).click();
		await expect(group.getByText("Keep at least one.")).toBeVisible();
		expect(await tableTop(page)).toBe(before);
	});
});

const HTTP_UNAVAILABLE = 503;
const HTTP_UNAUTHORIZED = 401;
const HTTP_BAD_REQUEST = 400;
/** The message belongs to its buttons: no other line fits between them. */
const NOTICE_GAP_PX = 12;
const BOM = [0xef, 0xbb, 0xbf];

const MANY_ROWS = Array.from({ length: 1001 }, (_, i) => ({
	day: "2026-12-13",
	event: "noBid",
	adapter: `адаптер-${i + 1}`,
	count: 1,
	wins: 0,
	cpmAvg: null,
}));

/** Row 1,001 on screen for so long that the page has forgotten the first thousand. */
async function openLongOnRow1001(page: Page, api: ApiMock): Promise<void> {
	await page.clock.install();
	await signIn(page, api);
	api.set(STATS, (request) => ({
		status: HTTP_OK,
		body: statsAnswerFor(request.url(), MANY_ROWS),
	}));
	await page.goto("/stats");
	await expect(page.getByText(/^1–(10|25) of 1,001$/)).toBeVisible();
	await page.getByRole("combobox", { name: "Rows" }).selectOption("500");
	const next = page.getByRole("button", { name: "Next page" });
	await next.click();
	await next.click();
	await expect(shown(page, "адаптер-1001")).toBeVisible();
	await page.clock.fastForward("06:00");
	await page.evaluate(() => window.scrollTo(0, 0));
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
	test("saves the rows of the table in its words, for Excel, without a request", async ({
		page,
		api,
	}) => {
		await openStats(page, api);
		const asked = api.count(STATS);
		const download = page.waitForEvent("download");
		await csvButton(page).click();
		const file = await download;
		expect(file.suggestedFilename()).toMatch(
			/^stats_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/,
		);
		const saved = await readFile(await file.path());
		expect([...saved.subarray(0, BOM.length)]).toEqual(BOM);
		expect(saved.subarray(BOM.length).toString("utf8").split("\r\n")).toEqual([
			'Day (UTC),Event,Adapter,Events,Bids,Wins,"eCPM, USD","Revenue, USD"',
			"2026-12-13,Bid won,AdTell ad,2147483647,2147483647,2147483647,999.99,2147462172.164",
			"2026-12-13,Ad failed to show,Prebid,1,0,0,,0.000",
			"2026-12-13,Page view,,300,0,0,,0.000",
		]);
		await expect(page.getByText("CSV downloaded.")).toBeVisible();
		expect(api.count(STATS)).toBe(asked);
	});

	test("far down the table the file has the first 1,000 rows, asked for once; the button stays focused", async ({
		page,
		api,
	}) => {
		await openLongOnRow1001(page, api);
		const asked = api.count(STATS);
		const release = api.hold(STATS);
		await csvButton(page).focus();
		await page.keyboard.press("Enter");
		await expect(page.getByText("Preparing the CSV…")).toBeVisible();
		await expect(csvButton(page)).toHaveAttribute("aria-disabled", "true");
		await expect(csvButton(page)).toBeFocused();
		// A second press while busy sends nothing
		await page.keyboard.press("Enter");

		const download = page.waitForEvent("download");
		release();
		const text = await readFile(await (await download).path(), "utf8");
		await expect(
			page.getByText("CSV has the first 1,000 of 1,001 rows."),
		).toBeVisible();
		await expect(csvButton(page)).not.toHaveAttribute("aria-disabled");
		expect(api.count(STATS)).toBe(asked + 1);
		const lines = text.split("\r\n");
		expect(lines).toHaveLength(1001);
		expect(lines[1]).toContain("адаптер-1,");
		expect(lines[1000]).toContain("адаптер-1000,");
	});

	test("an outage saves no file and says so", async ({ page, api }) => {
		await openLongOnRow1001(page, api);
		api.set(STATS, {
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
		await expect(shown(page, "адаптер-1001")).toBeVisible();
	});

	for (const size of [SMALL_PHONE, PHONE, SM_EDGE, DESKTOP]) {
		test(`at ${size.width} px the longest notice stands in its own place and moves nothing`, async ({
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
		test(`at ${size.width} px the longest notice stands in its own place and moves nothing`, async ({
			page,
			api,
		}) => {
			await longestNoticeKeepsPlace(page, api, size);
		});
	}
});

/** The 401 notice wraps to two lines and ends with Sign in, inside the space reserved for it. */
async function longestNoticeKeepsPlace(
	page: Page,
	api: ApiMock,
	size: { width: number; height: number },
): Promise<void> {
	await page.setViewportSize(size);
	await openLongOnRow1001(page, api);
	api.set(STATS, {
		status: HTTP_UNAUTHORIZED,
		body: { error: "Unauthorized" },
	});
	const release = api.hold(STATS);
	const title = page.getByRole("heading", { level: 1 });
	const tiles = page.getByRole("list", { name: "Totals" });
	const places = async () => [
		await title.boundingBox(),
		await csvButton(page).boundingBox(),
		await tiles.boundingBox(),
		await tableTop(page),
	];
	const before = await places();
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
	expect(await places()).toEqual(before);

	const line = await page.getByTestId("export-notice").boundingBox();
	// On a phone the buttons share the line of the title, and the words start under both
	const isPhone = size.width < SM_EDGE.width;
	const above = isPhone
		? page.getByText(/^Prebid auction events/)
		: csvButton(page);
	const button = await above.boundingBox();
	const nextBlock = await tiles.boundingBox();
	if (!line || !button || !nextBlock) throw new Error("not on screen");
	const gap = line.y - (button.y + button.height);
	expect(gap).toBeGreaterThanOrEqual(0);
	expect(gap).toBeLessThanOrEqual(NOTICE_GAP_PX);
	expect(line.y + line.height).toBeLessThanOrEqual(nextBlock.y);
	expect((await overflow(page)).pageOverflow).toBeLessThanOrEqual(0);
}

const LIST_VIEWS = `GET ${SAVED_VIEWS}`;
const ADD_VIEW = `POST ${SAVED_VIEWS}`;
const LAPTOP = { width: 1024, height: 768 };
const ALL_METRICS = ["count", "bids", "wins", "cpmAvg"];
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
		// The view's columns only: Day, the count metric and the revenue every view has
		await expect(page.getByRole("columnheader")).toHaveText([
			"Day (UTC)",
			"Events",
			"Revenue, USD",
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
const SCROLLED_PX = 100;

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
		await expect(signInIn(frame(page))).toBeVisible();
		await expect(
			frame(page).getByRole("button", { name: "Try again", exact: true }),
		).toHaveCount(0);
		await expect(savedViews(page)).toContainText(SESSION_TEXT);
		await expect(signInIn(savedViews(page))).toBeVisible();
		await expect(
			savedViews(page).getByRole("button", { name: "Try again", exact: true }),
		).toHaveCount(0);

		// The backend takes the new session
		api.set(STATS, STATS_ROWS);
		api.set(LIST_VIEWS, { status: HTTP_OK, body: { items: [] } });
		await signInIn(frame(page)).click();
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
				const action = frame(page).getByRole("button", {
					name: button,
					exact: true,
				});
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
