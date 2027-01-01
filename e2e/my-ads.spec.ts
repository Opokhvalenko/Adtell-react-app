import type { Page } from "@playwright/test";
import type { ApiMock, MockResponse } from "./fixtures";
import { expect, signIn, test } from "./fixtures";

const LIST = "GET /api/adserver/line-items";
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;
/** The page retries a 5xx twice before it shows the error. */
const FAILED_TRIES = 3;
const PHONE = { width: 320, height: 640 };
/** Phones and tablets show cards; 1024 is the narrowest table (`lg`, the tightest fit). */
const WIDTHS = [320, 375, 768, 1023, 1024, 1440];
const TABLE_FROM = 1024;
const HEIGHT = 800;
const LIMIT = 20;
/**
 * Many sizes widen the Size column, which squeezes the buttons' column. The form sells 4;
 * 12 is what the BE could still return, the worst case for the buttons.
 */
const WORST_CASE_SIZES = [
	"970x90",
	"728x90",
	"300x250",
	"320x50",
	"160x600",
	"300x600",
	"970x250",
	"336x280",
	"320x100",
	"468x60",
	"250x250",
	"120x600",
];

/** The most the server takes: `MAX_NAME_LENGTH` and `MAX_GEO` in its `schemas.ts`. */
const MAX_NAME_LENGTH = 200;
const MANY_COUNTRIES = Array.from({ length: 20 }, () => "UA");

/** "rgb(r, g, b)" or "rgba(r, g, b, a)" → [r, g, b] */
function channelsOf(color: string): [number, number, number] {
	const [r = 0, g = 0, b = 0] = (color.match(/\d+(\.\d+)?/g) ?? []).map(Number);
	return [r, g, b];
}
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
	preview: { kind: "image"; url: string } | { kind: "html" } | { kind: "none" };
};

/** A 1×1 PNG: the stored creative image the BE serves at `/api/creative-images/<uuid>`. */
const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	"base64",
);
const IMAGE_PATH = "/api/creative-images/3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b";
const BROKEN_IMAGE_PATH =
	"/api/creative-images/0a1b2c3d-4e5f-4a7b-9c8d-7e6f5a4b3c2d";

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
		preview: { kind: "image", url: IMAGE_PATH },
	};
}

function serveImages(api: ApiMock): void {
	api.set(`GET ${IMAGE_PATH}`, {
		status: HTTP_OK,
		contentType: "image/png",
		body: PNG,
	});
	api.set(`GET ${BROKEN_IMAGE_PATH}`, { status: HTTP_NOT_FOUND });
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

/** Answers what the ad's box may ask for its HTML ad. */
function servePreview(api: ApiMock, one: Ad, answer: MockResponse): string {
	const key = `GET /api/adserver/line-items/${one.id}/preview`;
	api.set(key, answer);
	return key;
}

/** The cell with the ad's name; the buttons' cell repeats the name for screen readers. */
const nameCell = (page: Page, name: string) =>
	page
		.getByRole("cell")
		.filter({ has: page.locator("span:not(.sr-only)", { hasText: name }) });

/** A small in-memory backend: PATCH and DELETE change what the next GET returns. */
function serveAds(api: ApiMock, start: Ad[]): { ads: Ad[] } {
	const state = { ads: [...start] };
	api.set(LIST, () => ({
		status: HTTP_OK,
		body: { items: state.ads, limit: LIMIT },
	}));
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
		serveImages(api);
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
			page.getByRole("paragraph").filter({
				hasText: "2 of 20 ads used. Only deleting an ad frees a place;",
			}),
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
		await expect(nameCell(page, WINTER.name)).toHaveCount(0);
		await expect(
			page.getByRole("heading", { level: 1, name: "My ads" }),
		).toBeFocused();
		expect(server.ads.map((a) => a.id)).toEqual([BANNER.id]);
		expect(api.count(`DELETE /api/adserver/line-items/${WINTER.id}`)).toBe(1);
	});

	test("each row shows its creative: an image, «HTML» when the ad cannot be shown, or «No preview» (also for a broken image); Delete ad is quiet", async ({
		page,
		api,
	}) => {
		const html = {
			...ad("65a1b2c3d4e5f60718293a03", "Rich HTML", true, BANNER.createdAt),
			preview: { kind: "html" as const },
		};
		const broken = {
			...ad("65a1b2c3d4e5f60718293a04", "Gone image", true, BANNER.createdAt),
			preview: { kind: "image" as const, url: BROKEN_IMAGE_PATH },
		};
		const outside = {
			...ad("65a1b2c3d4e5f60718293a05", "Outside url", true, BANNER.createdAt),
			preview: { kind: "image" as const, url: "https://evil.example/x.png" },
		};
		serveAds(api, [WINTER, html, broken, outside]);
		const asked = servePreview(api, html, { status: HTTP_NOT_FOUND });
		await page.goto("/ads/mine");

		const cellOf = (name: string) => nameCell(page, name);
		const image = cellOf(WINTER.name).locator("img");
		await expect(image).toHaveAttribute("src", IMAGE_PATH);
		// Decoded, not just requested
		await expect
			.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
			.toBe(1);
		await expect.poll(() => api.count(asked)).toBe(1);
		await expect(
			cellOf(html.name).getByText("HTML", { exact: true }),
		).toBeVisible();
		await expect(cellOf(html.name).locator("img, iframe")).toHaveCount(0);
		await expect(cellOf(broken.name)).toContainText("No preview");
		await expect(cellOf(broken.name).locator("img")).toHaveCount(0);
		// Not trusted, so never requested: the `violations` fixture fails on any outside host
		await expect(cellOf(outside.name)).toContainText("No preview");
		await expect(cellOf(outside.name).locator("img")).toHaveCount(0);

		// Delete ad has the plain button's fill (no solid red) and red, not white, text
		// Both read in one frame, so a colour transition cannot split them
		const buttonOf = (name: string) =>
			page.getByRole("button", { name, exact: true }).elementHandle();
		const [del, pause] = await page.evaluate(
			(buttons) =>
				buttons.map((el) => {
					if (!el) throw new Error("button not found");
					const s = getComputedStyle(el);
					return { color: s.color, background: s.backgroundColor };
				}),
			[
				await buttonOf(`Delete ad ${WINTER.name}`),
				await buttonOf(`Pause ${WINTER.name}`),
			],
		);
		expect(del.background).toBe(pause.background);
		// channelsOf reads only rgb(); another colour space must fail here, not pass wrongly
		expect(del.color).toMatch(/^rgba?\(/);
		const [red, green, blue] = channelsOf(del.color);
		expect(red).toBeGreaterThan(green);
		expect(red).toBeGreaterThan(blue);
	});

	test("an HTML ad shows itself, small: in the sandbox and out of reach", async ({
		page,
		api,
		violations,
	}) => {
		const html = {
			...ad("65a1b2c3d4e5f60718293a08", "Rich HTML", true, BANNER.createdAt),
			preview: { kind: "html" as const },
		};
		serveAds(api, [html]);
		const asked = servePreview(api, html, {
			status: HTTP_OK,
			body: {
				html: `<style>#ad{width:300px;height:250px;background:rgb(200,0,0)}</style><a id="ad" href="https://shop.example/" style="display:block">Sale</a><button autofocus>Buy</button><script>
					let parentPage = "open";
					try { void parent.document; } catch { parentPage = "blocked"; }
					document.body.dataset.look = parentPage + " " + window.origin + " " + innerWidth + "x" + innerHeight;
				</script>`,
				w: 300,
				h: 250,
			},
		});
		await page.goto("/ads/mine");
		const cell = nameCell(page, html.name);
		const frame = cell.locator("iframe");
		const inside = cell.frameLocator("iframe");
		// Its scripts run, at the ad's real size, and cannot reach this page
		await expect(inside.locator("body")).toHaveAttribute(
			"data-look",
			"blocked null 300x250",
		);
		await expect(cell.getByText("HTML", { exact: true })).toHaveCount(0);

		for (const width of WIDTHS) {
			await page.setViewportSize({ width, height: HEIGHT });
			const fit = await frame.evaluate((el) => {
				const box = el.parentElement;
				if (!box) throw new Error("preview box not found");
				const ad = el.getBoundingClientRect();
				const room = box.getBoundingClientRect();
				return {
					inside:
						ad.left >= room.left - 0.5 &&
						ad.right <= room.right + 0.5 &&
						ad.top >= room.top - 0.5 &&
						ad.bottom <= room.bottom + 0.5,
					ratio: ad.width / ad.height,
					fills: ad.height / room.height,
				};
			});
			expect(fit.inside, `${width} px`).toBe(true);
			expect(fit.ratio, `${width} px`).toBeCloseTo(300 / 250, 1);
			expect(fit.fills, `${width} px`).toBeCloseTo(1, 1);
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			);
			expect(overflow, `${width} px`).toBeLessThanOrEqual(0);
		}

		// A press on the ad does nothing: no new tab, no move away, no focus
		const box = await frame.boundingBox();
		if (!box) throw new Error("the ad is not laid out");
		const pagesBefore = page.context().pages().length;
		await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
		const focused = () =>
			page.evaluate(() => document.activeElement?.tagName ?? "");
		expect(await focused()).not.toBe("IFRAME");
		// Tab goes past it, from the page title to the row's first button
		const pause = page.getByRole("button", { name: `Pause ${html.name}` });
		await page.getByRole("heading", { level: 1, name: "My ads" }).focus();
		for (let i = 0; i < 10; i += 1) {
			await page.keyboard.press("Tab");
			expect(await focused()).not.toBe("IFRAME");
			if (await pause.evaluate((el) => el === document.activeElement)) break;
		}
		await expect(pause).toBeFocused();
		expect(page.context().pages()).toHaveLength(pagesBefore);
		await expect(page).toHaveURL(/\/ads\/mine$/);

		// Pausing the ad neither asks for the preview again nor draws it anew
		await frame.evaluate((el) => {
			el.dataset.same = "yes";
		});
		await pause.click();
		await expect(
			page.getByRole("button", { name: `Resume ${html.name}` }),
		).toBeVisible();
		await expect(frame).toHaveAttribute("data-same", "yes");
		expect(api.count(asked)).toBe(1);
		expect(violations).toEqual([]);
	});

	test("a preview is asked for only when its row comes near the screen", async ({
		page,
		api,
	}) => {
		const ads = Array.from({ length: LIMIT }, (_, i) => ({
			...ad(
				`65a1b2c3d4e5f60718293b${String(i).padStart(2, "0")}`,
				`Rich ${i}`,
				true,
				BANNER.createdAt,
			),
			preview: { kind: "html" as const },
		}));
		await page.setViewportSize({ width: 375, height: HEIGHT });
		serveAds(api, ads);
		const keys = ads.map((one) =>
			servePreview(api, one, {
				status: HTTP_OK,
				body: { html: "<b>Sale</b>", w: 300, h: 250 },
			}),
		);
		await page.goto("/ads/mine");
		await expect(nameCell(page, "Rich 0").locator("iframe")).toBeVisible();
		await expect.poll(() => api.count(keys[0])).toBe(1);
		const last = keys[LIMIT - 1];
		expect(api.count(last)).toBe(0);

		await page
			.getByRole("button", { name: `Pause Rich ${LIMIT - 1}` })
			.scrollIntoViewIfNeeded();
		await expect.poll(() => api.count(last)).toBe(1);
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
		// The page frames the backend's form with the current theme
		await expect
			.poll(() =>
				api.calls.some((c) =>
					/^GET \/create-lineitem\?theme=(light|dark)$/.test(c),
				),
			)
			.toBe(true);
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
		await expect(nameCell(page, WINTER.name)).toBeVisible();
	});

	test("at every width a long name is shown whole, no row button breaks onto two lines and nothing spills sideways", async ({
		page,
		api,
	}) => {
		const longName =
			"Winter sale banner for the whole family with free delivery across the country";
		const active = {
			...ad("65a1b2c3d4e5f60718293a06", longName, true, BANNER.createdAt),
			sizes: WORST_CASE_SIZES,
			minCpm: 1.5,
			maxCpm: 12.25,
			geo: MANY_COUNTRIES,
			frequencyPerDay: 1000,
		};
		// Paused, so its row has the longer «Resume» (and «Resuming…» on the way)
		const paused = {
			...ad(
				"65a1b2c3d4e5f60718293a07",
				// The longest name the server takes, with no space to break at
				"W".repeat(MAX_NAME_LENGTH),
				false,
				BANNER.createdAt,
			),
			sizes: WORST_CASE_SIZES,
		};
		serveAds(api, [active, paused]);
		await page.goto("/ads/mine");

		// Neither cut by its own box nor by a clipping one around it
		const cutNames = () =>
			page
				.locator("tbody td:first-child span:not(.sr-only, [aria-hidden])")
				.evaluateAll((spans) =>
					spans
						.filter((el) => {
							const cell = el.closest("td");
							if (!cell) throw new Error("name cell not found");
							return (
								el.scrollWidth > el.clientWidth ||
								getComputedStyle(el).textOverflow === "ellipsis" ||
								el.getBoundingClientRect().right >
									cell.getBoundingClientRect().right
							);
						})
						.map((el) => el.textContent),
				);

		const checkRows = async (labels: string[]) => {
			const buttons = [
				...labels.map((name) =>
					page.getByRole("button", { name, exact: true }),
				),
				...[active, paused].map(({ name }) =>
					page.getByRole("link", { name: `Statistics ${name}`, exact: true }),
				),
			];
			for (const width of WIDTHS) {
				await page.setViewportSize({ width, height: HEIGHT });
				for (const button of buttons) {
					await expect(button).toBeVisible();
					// The button's first node is its visible label; the ad name after it is sr-only
					const lines = await button.evaluate((el) => {
						const label = el.firstChild;
						if (label?.nodeType !== Node.TEXT_NODE) {
							throw new Error("the label is not the button's first node");
						}
						const range = document.createRange();
						range.selectNodeContents(label);
						return new Set(
							Array.from(range.getClientRects(), (r) => Math.round(r.top)),
						).size;
					});
					expect(lines, `${width} px`).toBe(1);
				}
				expect(await cutNames(), `${width} px`).toEqual([]);
				await expect(page.locator("tbody tr").first(), `${width} px`).toHaveCSS(
					"display",
					width < TABLE_FROM ? "grid" : "table-row",
				);
				// The whole table fits its rounded box: no button behind its edge or a scrollbar
				const spill = await page
					.getByRole("table", { name: "My ads" })
					.evaluate((el) => {
						const box = el.parentElement;
						if (!box) throw new Error("table box not found");
						return box.scrollWidth - box.clientWidth;
					});
				expect(spill, `${width} px`).toBeLessThanOrEqual(0);
				const overflow = await page.evaluate(
					() => document.documentElement.scrollWidth - window.innerWidth,
				);
				expect(overflow, `${width} px`).toBeLessThanOrEqual(0);
			}
		};

		await checkRows([
			`Pause ${active.name}`,
			`Delete ad ${active.name}`,
			`Resume ${paused.name}`,
			`Delete ad ${paused.name}`,
		]);

		// While the requests are on their way the labels are the longest: «Pausing…», «Resuming…»
		const releasePause = api.hold(
			`PATCH /api/adserver/line-items/${active.id}`,
		);
		const releaseResume = api.hold(
			`PATCH /api/adserver/line-items/${paused.id}`,
		);
		await page
			.getByRole("button", { name: `Pause ${active.name}`, exact: true })
			.click();
		await page
			.getByRole("button", { name: `Resume ${paused.name}`, exact: true })
			.click();
		await checkRows([`Pausing… ${active.name}`, `Resuming… ${paused.name}`]);
		releasePause();
		releaseResume();
		// Both requests finished: each row shows its new label
		await expect(
			page.getByRole("button", { name: `Resume ${active.name}`, exact: true }),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: `Pause ${paused.name}`, exact: true }),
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
		// The thumbnail sits left of the name, on the same line
		const cell = nameCell(page, WINTER.name);
		const thumb = await cell.locator("img").boundingBox();
		const name = await cell.getByText(WINTER.name).boundingBox();
		if (!thumb || !name) throw new Error("thumbnail or name not laid out");
		expect(thumb.x + thumb.width).toBeLessThanOrEqual(name.x);
		expect(thumb.y).toBeLessThan(name.y + name.height);
		expect(name.y).toBeLessThan(thumb.y + thumb.height);
		// Column headings are for screen readers only on phones
		await expect(
			page.getByRole("columnheader", { name: "Size" }),
		).toBeAttached();
	});

	test("each ad says its price, countries and cap, and «Statistics» opens its rows", async ({
		page,
		api,
	}) => {
		const priced = {
			...BANNER,
			minCpm: 1.5,
			maxCpm: 3,
			geo: ["UA", "PL"],
			frequencyPerDay: 3,
		};
		serveAds(api, [WINTER, priced]);
		api.set("GET /api/analytics/stats", {
			status: HTTP_OK,
			body: {
				rows: [],
				totalRows: 0,
				totals: { count: 0, bids: 0, wins: 0, cpmAvg: 0 },
			},
		});
		await page.goto("/ads/mine");
		await expect(nameCell(page, WINTER.name)).toContainText(
			"No price set All countries No daily cap",
		);
		await expect(nameCell(page, priced.name)).toContainText(
			"3.00 USD CPM Shown in UA, PL 3 a day per visitor",
		);

		await page.getByRole("link", { name: `Statistics ${priced.name}` }).click();
		await expect(page).toHaveURL(/\/stats\?/);
		const asked = new URL(page.url()).searchParams;
		expect(asked.get("creativeId")).toBe(priced.id);
		const DAY_MS = 86_400_000;
		const days =
			(Date.parse(asked.get("to") ?? "") -
				Date.parse(asked.get("from") ?? "")) /
			DAY_MS;
		expect(days).toBe(7);
		await expect
			.poll(() =>
				api.calls.some(
					(c) =>
						c.startsWith("GET /api/analytics/stats?") &&
						c.includes(`creativeId=${priced.id}`),
				),
			)
			.toBe(true);
		const line = page.getByText(`Only the ad «${priced.name}»`);
		await expect(line).toBeVisible();
		await page.getByRole("button", { name: "Show all ads" }).press("Enter");
		await expect(line).toBeHidden();
		await expect(page).not.toHaveURL(/creativeId=/);
		await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
		await page.goBack();
		await expect(line).toBeVisible();
	});

	test("a click that leaves the typed Creative ID does its work: the page moves only after it", async ({
		page,
		api,
	}) => {
		serveAds(api, [WINTER]);
		api.set("GET /api/analytics/stats", {
			status: HTTP_OK,
			body: {
				rows: [],
				totalRows: 0,
				totals: { count: 0, bids: 0, wins: 0, cpmAvg: 0 },
			},
		});
		await page.goto("/stats");
		// A low button: the pointer would leave it if the line above moved it
		const hour = page.getByRole("button", { name: "Hour", exact: true });
		await expect(hour).toHaveAttribute("aria-pressed", "false");
		await page.getByLabel("Creative ID", { exact: true }).fill(WINTER.id);
		await hour.click();
		await expect(hour).toHaveAttribute("aria-pressed", "true");
		await expect(page.getByText(`Only the ad «${WINTER.name}»`)).toBeVisible();
	});
});
