import type { ApiMock } from "./fixtures";
import { expect, signIn, test } from "./fixtures";

const LIST = "GET /api/adserver/line-items";
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;
/** The page retries a 5xx twice before it shows the error. */
const FAILED_TRIES = 3;
const PHONE = { width: 320, height: 640 };
/** Enough for the page's two retries of a 5xx (1 s + 2 s) and the answer. */
const RETRIES_MS = 15_000;

type Ad = {
	id: string;
	name: string;
	sizes: string[];
	adType: string;
	geo: string[];
	minCpm: number | null;
	maxCpm: number | null;
	frequencyPerDay: number | null;
	active: boolean;
	creativeId: string;
	createdAt: string;
};

function ad(id: string, name: string, active: boolean, createdAt: string): Ad {
	return {
		id,
		name,
		sizes: ["300x250"],
		adType: "banner",
		geo: [],
		minCpm: null,
		maxCpm: null,
		frequencyPerDay: null,
		active,
		creativeId: `c-${id}`,
		createdAt,
	};
}

const WINTER = ad(
	"65a1b2c3d4e5f60718293a01",
	"Реклама 🚀 зимова",
	true,
	"2026-12-14T06:27:00.000Z",
);
const BANNER = ad(
	"65a1b2c3d4e5f60718293a02",
	"Phone banner",
	false,
	"2026-12-13T18:02:00.000Z",
);

/** A small in-memory backend: PATCH and DELETE change what the next GET returns. */
function serveAds(api: ApiMock, start: Ad[]): { ads: Ad[] } {
	const state = { ads: [...start] };
	api.set(LIST, () => ({ status: HTTP_OK, body: { items: state.ads } }));
	for (const one of start) {
		const key = `/api/adserver/line-items/${one.id}`;
		api.set(`PATCH ${key}`, (request) => {
			const current = state.ads.find((a) => a.id === one.id);
			if (!current) return { status: HTTP_NOT_FOUND };
			const { active } = request.postDataJSON() as { active: boolean };
			const updated = { ...current, active };
			state.ads = state.ads.map((a) => (a.id === one.id ? updated : a));
			return { status: HTTP_OK, body: updated };
		});
		api.set(`DELETE ${key}`, () => {
			const had = state.ads.some((a) => a.id === one.id);
			state.ads = state.ads.filter((a) => a.id !== one.id);
			return { status: had ? HTTP_NO_CONTENT : HTTP_NOT_FOUND };
		});
	}
	return state;
}

test.describe("My ads", () => {
	test.beforeEach(async ({ page, api }) => {
		await signIn(page, api);
	});

	test("opens from the advertiser menu and lists the ads newest first", async ({
		page,
		api,
	}) => {
		serveAds(api, [WINTER, BANNER]);
		await page.goto("/ads/create");
		await page
			.getByRole("navigation", { name: "Advertiser" })
			.getByRole("link", { name: "My ads" })
			.click();

		await expect(page).toHaveURL(/\/ads\/mine$/);
		const rows = page.getByRole("table").getByRole("row");
		await expect(rows).toHaveCount(3);
		await expect(rows.nth(1)).toContainText(WINTER.name);
		await expect(rows.nth(2)).toContainText(BANNER.name);
		await expect(rows.nth(2)).toContainText("Paused");
		await expect(
			page.getByText("Only deleting an ad frees a place under your ad limit."),
		).toBeVisible();
	});

	test("pause, then delete with the keyboard: the row goes and focus lands on the title", async ({
		page,
		api,
	}) => {
		const server = serveAds(api, [WINTER, BANNER]);
		await page.goto("/ads/mine");

		await page.getByRole("button", { name: `Pause ${WINTER.name}` }).click();
		await expect(
			page.getByRole("button", { name: `Resume ${WINTER.name}` }),
		).toBeVisible();
		expect(server.ads[0].active).toBe(false);

		const deleteButton = page.getByRole("button", {
			name: `Delete ad ${WINTER.name}`,
		});
		await deleteButton.focus();
		await page.keyboard.press("Enter");
		const dialog = page.getByRole("dialog", {
			name: `Delete “${WINTER.name}”?`,
		});
		// The dialog element itself has no box (its panel is `fixed`): its title shows it is open
		const dialogTitle = dialog.getByRole("heading", {
			name: `Delete “${WINTER.name}”?`,
		});
		await expect(dialogTitle).toBeVisible();
		await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();

		// Esc first: nothing deleted, focus back on the row's button
		await page.keyboard.press("Escape");
		await expect(dialog).toHaveCount(0);
		await expect(deleteButton).toBeFocused();

		await page.keyboard.press("Enter");
		await expect(dialogTitle).toBeVisible();
		await page.keyboard.press("Tab");
		await page.keyboard.press("Enter");

		await expect(dialog).toHaveCount(0);
		await expect(page.getByRole("main").getByRole("status")).toHaveText(
			"Ad deleted.",
		);
		await expect(
			page.getByRole("cell", { name: WINTER.name, exact: true }),
		).toHaveCount(0);
		await expect(
			page.getByRole("heading", { level: 1, name: "My ads" }),
		).toBeFocused();
		expect(server.ads.map((a) => a.id)).toEqual([BANNER.id]);
		expect(api.count(`DELETE /api/adserver/line-items/${WINTER.id}`)).toBe(1);
	});

	test("no ads: says so and links to Create ad", async ({ page, api }) => {
		serveAds(api, []);
		await page.goto("/ads/mine");
		await expect(page.getByText("You have no ads yet.")).toBeVisible();
		await page
			.getByRole("main")
			.getByRole("link", { name: "Create ad" })
			.click();
		await expect(page).toHaveURL(/\/ads\/create$/);
	});

	test("a server error shows Try again, which loads the list", async ({
		page,
		api,
	}) => {
		let tries = 0;
		api.set(LIST, () => {
			tries += 1;
			return tries <= FAILED_TRIES
				? { status: HTTP_SERVER_ERROR, body: { message: "db down" } }
				: { status: HTTP_OK, body: { items: [WINTER] } };
		});
		await page.goto("/ads/mine");
		// Two retries with 1 s and 2 s waits come first
		await expect(
			page.getByRole("heading", { name: "Couldn’t load your ads." }),
		).toBeVisible({ timeout: RETRIES_MS });
		await expect(page.getByText("db down")).toHaveCount(0);

		await page.getByRole("button", { name: "Try again" }).click();
		await expect(
			page.getByRole("cell", { name: WINTER.name, exact: true }),
		).toBeVisible();
	});

	test("on a 320 px phone the ads are cards with no sideways scroll", async ({
		page,
		api,
	}) => {
		await page.setViewportSize(PHONE);
		serveAds(api, [WINTER, BANNER]);
		await page.goto("/ads/mine");
		await expect(
			page.getByRole("button", { name: `Pause ${WINTER.name}` }),
		).toBeVisible();
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		);
		expect(overflow).toBeLessThanOrEqual(0);
		// Column headings are for screen readers only on phones
		await expect(
			page.getByRole("columnheader", { name: "Size" }),
		).toBeAttached();
	});
});
