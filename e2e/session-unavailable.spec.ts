import type { Page } from "@playwright/test";
import { type ApiMock, expect, signIn, test } from "./fixtures";
import { USER } from "./mockData";

const ME = "GET /api/auth/me";
const REFRESH = "POST /api/auth/refresh";
const DOWN = { status: 503, body: { error: "Busy", statusCode: 503 } };
const REFUSED = { status: 401, body: { error: "Unauthorized" } };
/** The Stats page's own file: held back, the page comes well after the session's answer. */
const STATS_CHUNK = /\/assets\/StatsPage-[^/]+\.js$/;
const HINT = "adtell_session";

const main = (page: Page) => page.getByRole("main");
const title = (page: Page, name: string) =>
	main(page).getByRole("heading", { level: 1, name, exact: true });
const tryAgain = (page: Page) =>
	main(page).getByRole("button", { name: "Try again", exact: true });
const hint = (page: Page) =>
	page.evaluate((key) => localStorage.getItem(key), HINT);

async function signedInBefore(page: Page, api: ApiMock): Promise<void> {
	await signIn(page, api);
	api.set("GET /api/analytics/stats", { status: 200, body: [] });
	api.set("GET /api/adserver/line-items", { status: 200, body: [] });
}

for (const path of ["/stats", "/ads/mine", "/ads/create", "/ads/demo"]) {
	test(`${path}: a server that is down is not a sign-in form`, async ({
		page,
		api,
	}) => {
		await signedInBefore(page, api);
		api.set(ME, DOWN);
		await page.goto(path);
		await expect(title(page, "Server unavailable")).toBeVisible();
		await expect(tryAgain(page)).toBeVisible();
		await expect(page).toHaveURL(path);
		await expect(page).toHaveTitle("Server unavailable · AdTell");
		await expect(title(page, "Sign in")).toHaveCount(0);
		expect(await hint(page)).toBe("1");
	});
}

for (const status of [429, 503]) {
	test(`a refresh answered ${status} keeps the session`, async ({
		page,
		api,
	}) => {
		await signedInBefore(page, api);
		api.set(ME, REFUSED);
		api.set(REFRESH, { status, body: { error: "Busy", statusCode: status } });
		await page.goto("/stats");
		await expect(title(page, "Server unavailable")).toBeVisible();
		expect(await hint(page)).toBe("1");
	});
}

test("«Try again» by keyboard opens the page, with focus on its title once its code is there", async ({
	page,
	api,
}) => {
	await signedInBefore(page, api);
	api.set(ME, DOWN);
	let releaseCode: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		releaseCode = resolve;
	});
	await page.route(STATS_CHUNK, async (route) => {
		await gate;
		await route.fallback();
	});
	await page.goto("/stats");
	await expect(title(page, "Server unavailable")).toBeVisible();

	api.set(ME, { status: 200, body: USER });
	const releaseAnswer = api.hold(ME);
	await tryAgain(page).focus();
	await page.keyboard.press("Enter");
	await expect(main(page).getByRole("alert")).toHaveText("Trying again…");
	const asked = api.count(ME);
	await page.keyboard.press("Enter");
	await expect(tryAgain(page)).toBeFocused();
	expect(api.count(ME)).toBe(asked);

	const askedForCode = page.waitForRequest(STATS_CHUNK);
	releaseAnswer();
	await askedForCode;
	releaseCode();
	await expect(title(page, "Statistics")).toBeFocused();
	await expect(page).toHaveURL("/stats");
	await expect(page).toHaveTitle("Statistics · AdTell");
});

test("«Try again» when the session is gone: sign in, then back to the page", async ({
	page,
	api,
}) => {
	await signedInBefore(page, api);
	api.set(ME, DOWN);
	await page.goto("/stats");
	await expect(title(page, "Server unavailable")).toBeVisible();
	api.set(ME, REFUSED);
	await tryAgain(page).click();
	await expect(page).toHaveURL("/login");
	expect(await hint(page)).toBeNull();

	api.set(ME, { status: 200, body: USER });
	await main(page).getByLabel("Email").fill("user@example.com");
	await main(page).getByLabel("Password", { exact: true }).fill("Secret-pass1");
	await main(page)
		.getByRole("button", { name: "Sign in", exact: true })
		.click();
	await expect(page).toHaveURL("/stats");
	await expect(title(page, "Statistics")).toBeFocused();
});

for (const width of [320, 375]) {
	test(`the button does not move while it retries (${width} px)`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width, height: 740 });
		await signedInBefore(page, api);
		api.set(ME, DOWN);
		await page.goto("/stats");
		const before = await tryAgain(page).boundingBox();
		api.hold(ME);
		await tryAgain(page).click();
		await expect(main(page).getByRole("alert")).toHaveText("Trying again…");
		expect((await tryAgain(page).boundingBox())?.y).toBe(before?.y);
	});
}
