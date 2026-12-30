import type { Page } from "@playwright/test";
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
const tile = (page: Page, name: RegExp) =>
	page
		.getByRole("group", { name: "Metrics in the table" })
		.getByRole("button", { name });
const adapter = (page: Page) => page.getByRole("combobox", { name: "Adapter" });
const cpmFrom = (page: Page) => page.getByRole("textbox", { name: "CPM from" });
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const params = (page: Page) =>
	Object.fromEntries(new URL(page.url()).searchParams);

async function openStats(page: Page, api: ApiMock, path = "/stats") {
	await signIn(page, api);
	serveRows(api);
	await page.goto(path);
	await expect(page.getByText("1–25 of 25")).toBeVisible();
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
	await expect(tile(page, /^Wins/)).toHaveAttribute("aria-pressed", "true");
	await expect(tile(page, /^Events/)).toHaveAttribute("aria-pressed", "false");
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
		for (const name of [/^Events/, /^Wins/, /^eCPM/])
			await tile(page, name).click();
		expect(params(page)).toMatchObject({
			adapter: "adtell",
			cpmMin: "2",
			metrics: "",
		});

		await page.reload();
		await expect(adapter(page)).toHaveValue("adtell");
		await expect(cpmFrom(page)).toHaveValue("2");
		for (const name of [/^Events/, /^Wins/, /^eCPM/])
			await expect(tile(page, name)).toHaveAttribute("aria-pressed", "false");

		for (const name of [/^eCPM/, /^Wins/, /^Events/]) {
			await page.goBack();
			await expect(tile(page, name)).toHaveAttribute("aria-pressed", "true");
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
		await expect(page.getByText("1–25 of 25")).toBeVisible();
		expect(await scrollY(page)).toBe(place);
		await expect(group(page, "Hour")).toBeFocused();

		await page.evaluate(() => window.scrollBy(0, 400));
		await page.goBack();
		await expect(group(page, "Hour")).toHaveAttribute("aria-pressed", "false");
		await expect.poll(() => scrollY(page)).toBe(place);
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
