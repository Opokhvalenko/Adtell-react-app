import type { Locator, Page } from "@playwright/test";
import { statsAnswer } from "../src/test/statsAnswer";
import type { ApiMock } from "./fixtures";
import { expect, signIn, test } from "./fixtures";
import { USER } from "./mockData";

const STATS = "GET /api/analytics/stats";
const PHONE = { width: 375, height: 740 };
/** Longer than the wait before quick choices are sent. */
const SETTLE_MS = 700;
/** The first page view and the ads of the page have been sent by then. */
const ADS_SETTLED_MS = 8_000;
const LINK =
	"/stats?from=2026-12-10&to=2026-12-11&groupBy=creativeId&metrics=wins&adapter=adtell&creativeId=%D1%97%26b&cpmMin=1.5";

function serveRows(api: ApiMock): void {
	api.set(STATS, {
		status: 200,
		body: statsAnswer(
			Array.from({ length: 25 }, (_, i) => ({
				day: "2026-12-13",
				event: "bidWon",
				adapter: "adtell",
				creativeId: `banner-${i + 1}`,
				count: 1,
				wins: 1,
				cpmAvg: 2,
			})),
		),
	});
}

const group = (page: Page, name: string) =>
	page
		.getByRole("group", { name: "Group by" })
		.getByRole("button", { name, exact: true });
const column = (page: Page, name: RegExp) =>
	page.getByRole("group", { name: "Columns" }).getByRole("button", { name });
const adapter = (page: Page) => page.getByRole("combobox", { name: "Adapter" });
const cpmFrom = (page: Page) => page.getByRole("textbox", { name: "CPM from" });
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const params = (page: Page) =>
	Object.fromEntries(new URL(page.url()).searchParams);

async function openStats(page: Page, api: ApiMock, path = "/stats") {
	await signIn(page, api);
	serveRows(api);
	await page.goto(path);
	await expect(page.getByText(/^1–(10|25) of 25$/)).toBeVisible();
}

async function expectLinkView(page: Page): Promise<void> {
	await expect(adapter(page)).toHaveValue("adtell");
	await expect(page.getByRole("textbox", { name: "Creative ID" })).toHaveValue(
		"ї&b",
	);
	await expect(cpmFrom(page)).toHaveValue("1.5");
	await expect(group(page, "Creative ID")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(group(page, "Day")).toHaveAttribute("aria-pressed", "false");
	await expect(column(page, /^Wins/)).toHaveAttribute("aria-pressed", "true");
	await expect(column(page, /^Events/)).toHaveAttribute(
		"aria-pressed",
		"false",
	);
}

test.describe("Stats view in the address", () => {
	test("a reload keeps the view, and Back takes one choice away at a time", async ({
		page,
		api,
	}) => {
		await openStats(page, api);
		await adapter(page).selectOption("adtell");
		await cpmFrom(page).fill("2");
		await cpmFrom(page).press("Enter");
		// Tab leaves the field, which applies the same price again, and goes through the empty one
		await page.keyboard.press("Tab");
		await page.keyboard.press("Tab");
		for (const name of [/^Events/, /^Bids/, /^Wins/, /^eCPM/])
			await column(page, name).click();
		expect(params(page)).toMatchObject({
			adapter: "adtell",
			cpmMin: "2",
			metrics: "",
		});

		await page.reload();
		await expect(adapter(page)).toHaveValue("adtell");
		await expect(cpmFrom(page)).toHaveValue("2");
		for (const name of [/^Events/, /^Bids/, /^Wins/, /^eCPM/])
			await expect(column(page, name)).toHaveAttribute("aria-pressed", "false");

		for (const name of [/^eCPM/, /^Wins/, /^Bids/, /^Events/]) {
			await page.goBack();
			await expect(column(page, name)).toHaveAttribute("aria-pressed", "true");
		}
		await page.goBack();
		await expect(cpmFrom(page)).toHaveValue("");
		await expect(adapter(page)).toHaveValue("adtell");
		await page.goBack();
		await expect(adapter(page)).toHaveValue("");
		await expect(page).toHaveURL("/stats");
	});

	test("two choices in one moment are both kept", async ({ page, api }) => {
		await openStats(page, api);
		// In one task, so nothing can be drawn between the two presses
		await group(page, "Creative ID").evaluate((first) => {
			for (const button of Array.from(
				first.parentElement?.querySelectorAll("button") ?? [],
			)) {
				if (["Creative ID", "Adapter"].includes(button.textContent ?? ""))
					button.click();
			}
		});
		await expect.poll(() => params(page).groupBy).toBe("day,event,creativeId");
	});

	test("on a phone a choice keeps the place and the focus; Back returns to where it was made", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(PHONE);
		await openStats(page, api);
		await group(page, "Hour").evaluate((el) =>
			el.scrollIntoView({ block: "center" }),
		);
		const place = await scrollY(page);
		expect(place).toBeGreaterThan(100);
		await group(page, "Hour").click();
		await expect(group(page, "Hour")).toHaveAttribute("aria-pressed", "true");
		await page.waitForTimeout(SETTLE_MS);
		await expect(page.getByText(/^1–(10|25) of 25$/)).toBeVisible();
		expect(await scrollY(page)).toBe(place);
		await expect(group(page, "Hour")).toBeFocused();

		await page.evaluate(() => window.scrollBy(0, 400));
		await page.goBack();
		await expect(group(page, "Hour")).toHaveAttribute("aria-pressed", "false");
		await expect.poll(() => scrollY(page)).toBe(place);
	});

	for (const [device, size] of [
		["a desktop", { width: 1280, height: 900 }],
		["a tablet", { width: 768, height: 900 }],
		["a phone", { width: 320, height: 640 }],
	] as const)
		test(`on ${device} the hint and «Reset filters» move nothing, and a press does not apply the text first`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await openStats(page, api);
			const filters = page.getByRole("button", { name: /^Filters/ });
			if (await filters.isVisible()) await filters.click();
			const top = () =>
				group(page, "Day").evaluate(
					(el) => el.getBoundingClientRect().top + window.scrollY,
				);
			const start = await top();
			await adapter(page).selectOption("adtell");
			const to = page.getByRole("textbox", { name: "CPM to" });
			await cpmFrom(page).fill("abc");
			await to.fill("x");
			await to.press("Enter");
			await expect(page.getByText(/^Not applied: .* and /)).toBeVisible();
			expect(await top()).toBe(start);
			await cpmFrom(page).fill("");
			await to.fill("3");
			await expect(
				page.getByText("Press Enter or leave the field to apply."),
			).toBeVisible();
			expect(await top()).toBe(start);

			// The right price is still being typed: a real press must not send it
			await expect(to).toBeFocused();
			// Once the partner is applied, another one stands above the totals
			await page.getByRole("button", { name: "Reset filters" }).last().click();
			await expect(page).toHaveURL("/stats");
			await expect(to).toHaveValue("");
			await expect(page.getByRole("combobox", { name: "Event" })).toBeFocused();
			expect(await top()).toBe(start);
			await page.goBack();
			await expect(adapter(page)).toHaveValue("adtell");
			await expect(to).toHaveValue("");
		});

	for (const width of [768, 1440])
		test(`at ${width} px «Press Enter» starts under the field typed in, «Reset filters» under the first`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: 900 });
			await openStats(page, api);
			const left = async (part: Locator) =>
				Math.round((await part.boundingBox())?.x ?? Number.NaN);
			const textLeft = (part: Locator) =>
				part.evaluate((el) => {
					const range = document.createRange();
					range.selectNodeContents(el);
					return Math.round(range.getBoundingClientRect().x);
				});
			const hint = page.getByText("Press Enter or leave the field to apply.", {
				exact: true,
			});
			const id = page.getByRole("textbox", { name: "Creative ID" });

			await expect(id).toHaveAttribute("placeholder", "Exact ID");
			await id.fill("ab");
			expect(await textLeft(hint)).toBe(await left(id));
			const reset = page.getByRole("button", { name: "Reset filters" });
			expect(await textLeft(reset)).toBe(
				await left(page.getByRole("combobox", { name: "Event" })),
			);
			await id.fill("");
			await cpmFrom(page).fill("2");
			expect(await textLeft(hint)).toBe(await left(cpmFrom(page)));

			// The longest error is wider than both price fields: it ends where they end
			const to = page.getByRole("textbox", { name: "CPM to" });
			const right = async (part: Locator) => {
				const box = await part.boundingBox();
				return Math.round((box?.x ?? Number.NaN) + (box?.width ?? 0));
			};
			await cpmFrom(page).fill("abc");
			await to.fill("x");
			await to.press("Enter");
			expect(await right(page.getByText(/^Not applied: .* and /))).toBe(
				await right(to),
			);

			// The pager stands level with the first column
			const table = page.getByRole("region", { name: "Statistics table" });
			expect(await textLeft(page.getByText("Rows", { exact: true }))).toBe(
				await textLeft(table.getByRole("button", { name: "Day (UTC)" })),
			);
		});

	test("Tab from the emptied last filter goes to «Reset filters», which goes away after it", async ({
		page,
		api,
	}) => {
		await openStats(page, api, "/stats?cpmMax=3");
		const to = page.getByRole("textbox", { name: "CPM to" });
		// Until the new numbers are asked for, another one stands above the totals
		const reset = page.getByRole("button", { name: "Reset filters" });
		await to.fill("");
		await page.keyboard.press("Tab");
		await expect(page).toHaveURL("/stats");
		await expect(reset.last()).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(group(page, "Day")).toBeFocused();
		await expect(reset).toHaveCount(0);

		await to.fill("3");
		await to.press("Enter");
		await to.fill("");
		await page.keyboard.press("Tab");
		await page.keyboard.press("Enter");
		await expect(page.getByRole("combobox", { name: "Event" })).toBeFocused();
		await expect(reset).toHaveCount(0);
	});

	test("on a phone with closed filters the empty table resets them and the focus goes to «Filters»", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(PHONE);
		await signIn(page, api);
		api.set(STATS, { status: 200, body: statsAnswer([]) });
		await page.goto("/stats?creativeId=nothing");
		const table = page.getByRole("region", { name: "Statistics table" });
		await expect(
			table.getByText("No events match these filters."),
		).toBeVisible();
		await table.getByRole("button", { name: "Reset filters" }).click();
		await expect(
			page.getByRole("button", { name: "Filters", exact: true }),
		).toBeFocused();
		await expect(page).toHaveURL("/stats");
		await expect(table.getByText("No data")).toBeVisible();
	});

	test("a guest who opens a link signs in and sees its view", async ({
		page,
		api,
	}) => {
		serveRows(api);
		api.set("GET /api/auth/me", { status: 200, body: USER });
		await page.goto(LINK);
		await expect(page).toHaveURL(/\/login/);
		const main = page.getByRole("main");
		await main.getByLabel("Email", { exact: true }).fill(USER.email);
		await main.getByLabel("Password", { exact: true }).fill("Correct-horse-1");
		await main.getByRole("button", { name: "Sign in", exact: true }).click();
		await expect(page).toHaveURL(LINK);
		await expectLinkView(page);
	});

	test("a changed filter sends no page view and asks for no new ad", async ({
		page,
		api,
	}) => {
		const events: string[] = [];
		api.set("POST /api/analytics/events", (request) => {
			events.push(request.postData() ?? "");
			return { status: 204 };
		});
		await openStats(page, api);
		await page.waitForTimeout(ADS_SETTLED_MS);
		const pageViews = () => events.join().split('"pageLoad"').length - 1;
		const adRequests = () =>
			api.count("GET /api/bid") + api.blockedPartners.length;
		expect(pageViews()).toBe(1);
		const adsBefore = adRequests();

		await adapter(page).selectOption("adtell");
		await group(page, "Hour").click();
		await expect.poll(() => params(page).adapter).toBe("adtell");
		await page.waitForTimeout(ADS_SETTLED_MS);
		expect(pageViews()).toBe(1);
		expect(adRequests()).toBe(adsBefore);
	});
});
