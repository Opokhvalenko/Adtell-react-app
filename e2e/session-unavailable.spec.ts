import type { Page } from "@playwright/test";
import { type ApiMock, expect, signIn, test } from "./fixtures";
import { USER } from "./mockData";

const ME = "GET /api/auth/me";
const REFRESH = "POST /api/auth/refresh";
const DOWN = { status: 503, body: { error: "Busy", statusCode: 503 } };
const REFUSED = { status: 401, body: { error: "Unauthorized" } };
const RENEWED_ELSEWHERE = { status: 409, body: { error: "Conflict" } };
/** The Stats page's own file: held back, the page comes well after the session's answer. */
const STATS_CHUNK = /\/assets\/StatsPage-[^/]+\.js$/;
const HINT = "adtell_session";
const RETRYING = "Trying again… This can take up to a minute.";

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

async function fillSignIn(page: Page): Promise<void> {
	await main(page).getByLabel("Email").fill("user@example.com");
	await main(page).getByLabel("Password", { exact: true }).fill("Secret-pass1");
	await main(page)
		.getByRole("button", { name: "Sign in", exact: true })
		.click();
}

for (const path of ["/stats", "/ads/mine", "/ads/create"]) {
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

test("another tab has just renewed the session (refresh 409): the page opens by itself", async ({
	page,
	api,
}) => {
	await signedInBefore(page, api);
	api.set(ME, REFUSED);
	api.set(REFRESH, RENEWED_ELSEWHERE);
	const release = api.hold(REFRESH);
	const refreshAsked = page.waitForRequest("**/api/auth/refresh");
	await page.goto("/stats");
	await refreshAsked;
	api.set(ME, { status: 200, body: USER });
	release();
	await expect(title(page, "Statistics")).toBeVisible();
	await expect(page).toHaveURL("/stats");
	expect(api.count(ME)).toBe(2);
	expect(api.count(REFRESH)).toBe(1);
});

test("refresh 409 and the repeat still refused: «Try again», not the sign-in form", async ({
	page,
	api,
}) => {
	await signedInBefore(page, api);
	api.set(ME, REFUSED);
	api.set(REFRESH, RENEWED_ELSEWHERE);
	await page.goto("/stats");
	await expect(title(page, "Server unavailable")).toBeVisible();
	await expect(page).toHaveURL("/stats");
	expect(api.count(ME)).toBe(2);
	expect(await hint(page)).toBe("1");

	api.set(ME, { status: 200, body: USER });
	await tryAgain(page).click();
	await expect(title(page, "Statistics")).toBeVisible();
});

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
	await expect(main(page).getByRole("alert")).toHaveText(RETRYING);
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

/** Longer than a loop «check, fail, check again» would need to send its next request. */
const NO_LOOP_MS = 1000;

test("Ad Demo opens for everyone, also while the server is down", async ({
	page,
	api,
}) => {
	await signedInBefore(page, api);
	api.set(ME, DOWN);
	await page.goto("/ads/demo");
	await expect(title(page, "Ad Demo")).toBeVisible();
	await expect(page).toHaveURL("/ads/demo");
	expect(await hint(page)).toBe("1");
});

test("from Advertise, where the check had failed: Create ad asks again by itself and opens", async ({
	page,
	api,
}) => {
	await signedInBefore(page, api);
	api.set(ME, DOWN);
	await page.goto("/advertise");
	const headerSignIn = page
		.getByRole("banner")
		.getByRole("link", { name: "Sign in", exact: true });
	await expect(headerSignIn).toBeVisible();
	expect(api.count(ME)).toBe(1);

	api.set(ME, { status: 200, body: USER });
	const release = api.hold(ME);
	await main(page).locator('a[href="/ads/create"]').first().click();
	await expect(main(page).getByRole("alert")).toHaveText(RETRYING);
	await expect(title(page, "Server unavailable")).toBeFocused();
	await expect(headerSignIn).toHaveCount(0);

	release();
	await expect(title(page, "Create ad")).toBeFocused();
	await expect(page).toHaveURL("/ads/create");
	expect(api.count(ME)).toBe(2);
});

test("a server still silent is asked once per opening: by address, then on the way back", async ({
	page,
	api,
}) => {
	await signedInBefore(page, api);
	api.set(ME, DOWN);
	await page.goto("/stats");
	await expect(title(page, "Server unavailable")).toBeVisible();
	await page.waitForTimeout(NO_LOOP_MS);
	expect(api.count(ME)).toBe(1);

	await page.getByRole("banner").getByRole("link").first().click();
	await expect(page).toHaveURL("/");
	await expect(title(page, "Server unavailable")).toHaveCount(0);
	await page.goBack();
	await expect(title(page, "Server unavailable")).toBeVisible();
	await expect.poll(() => api.count(ME)).toBe(2);
	await page.waitForTimeout(NO_LOOP_MS);
	expect(api.count(ME)).toBe(2);
	await expect(tryAgain(page)).not.toHaveAttribute("aria-disabled");
	await expect(main(page).getByRole("alert")).toContainText(
		"Could not check your session",
	);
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
	await fillSignIn(page);
	await expect(page).toHaveURL("/stats");
	await expect(title(page, "Statistics")).toBeFocused();
});

test("«Sign in» in the header of «Server unavailable» leads back to the page", async ({
	page,
	api,
}) => {
	await signedInBefore(page, api);
	api.set(ME, DOWN);
	await page.goto("/ads/mine");
	await expect(title(page, "Server unavailable")).toBeVisible();
	await page
		.getByRole("banner")
		.getByRole("link", { name: "Sign in", exact: true })
		.click();
	await expect(title(page, "Sign in")).toBeVisible();

	api.set(ME, { status: 200, body: USER });
	await fillSignIn(page);
	await expect(page).toHaveURL("/ads/mine");
	await expect(title(page, "My ads")).toBeFocused();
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
		await expect(main(page).getByRole("alert")).toHaveText(RETRYING);
		expect((await tryAgain(page).boundingBox())?.y).toBe(before?.y);
	});

	test(`with no network it says so, and the button does not move (${width} px)`, async ({
		page,
		api,
		context,
	}) => {
		await page.setViewportSize({ width, height: 740 });
		await signedInBefore(page, api);
		api.set(ME, DOWN);
		await page.goto("/stats");
		const before = await tryAgain(page).boundingBox();
		await context.setOffline(true);
		await expect(main(page).getByRole("alert")).toHaveText(
			"You are offline. Try again when the connection is back.",
		);
		expect((await tryAgain(page).boundingBox())?.y).toBe(before?.y);
	});
}
