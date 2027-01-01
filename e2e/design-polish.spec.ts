import type { Locator, Page } from "@playwright/test";
import { statsAnswer } from "../src/test/statsAnswer";
import type { ApiMock } from "./fixtures";
import {
	CLS_LIMIT,
	expect,
	readShifts,
	SAVED_VIEWS,
	signIn,
	test,
	trackShifts,
} from "./fixtures";
import { USER } from "./mockData";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_SERVICE_UNAVAILABLE = 503;
/** Sub-pixel rounding between two layouts of the same box. */
const SAME_WIDTH_PX = 1;
const HTTP_BAD_REQUEST = 400;
const LIST = "GET /api/adserver/line-items";
const ARTICLE = "GET /api/article/e2e-1";
const STATS = "GET /api/analytics/stats";
const FEED = "GET /api/feed";
/** WCAG 2.5.5 / Apple HIG: a target a finger can hit. */
const TOUCH_TARGET_PX = 44;
/** Box edges are fractional after layout: one pixel either way is the same edge. */
const EDGE_TOLERANCE_PX = 1;
/** The slot is content-box with a 1 px frame on each side. */
const SLOT_FRAME_PX = 2;
const DESKTOP_HEIGHT = 800;
/** Tailwind lg: from here a mouse gets the header bar. */
const LG_WIDTH = 1024;
/** A width just under lg, where a mouse still gets the menu button. */
const BELOW_LG_WIDTH = 1000;
/** Tailwind xl: from here a touch screen gets the bar too. */
const XL_WIDTH = 1280;
const PHONE_WIDTH = 375;
const TABLET_WIDTH = 768;
/** Widths where the header and the page content sit side by side (Tailwind lg to xl). */
const EDGE_WIDTHS = [LG_WIDTH, 1100, 1200, XL_WIDTH];
const PHONE_AND_TABLET_WIDTHS = [PHONE_WIDTH, TABLET_WIDTH];
/** A touch screen from lg to just under xl: the menu button, not the bar. */
const TOUCH_MENU_WIDTHS = [LG_WIDTH, 1100];
/** Mouse sizes: header actions and nav links, theme buttons, fields and form buttons. */
const MOUSE_ACTION_PX = 32;
const MOUSE_THEME_PX = 28;
const MOUSE_FIELD_PX = 40;

const AD = {
	id: "65a1b2c3d4e5f60718293a01",
	name: "Winter banner",
	sizes: ["300x250"],
	adType: "banner",
	geo: [],
	minCpm: null,
	maxCpm: null,
	frequencyPerDay: null,
	active: true,
	creativeId: "c-1",
	createdAt: "2026-12-14T06:27:00.000Z",
	preview: { kind: "none" },
};

function serveArticle(api: ApiMock): void {
	api.set(ARTICLE, {
		status: HTTP_OK,
		body: { url: "https://news.example/1", html: "<p>Article body</p>" },
	});
}

/** Two Stats rows, so the table shows its sort and page controls. */
const STATS_ROWS = [
	{
		day: "2026-12-13",
		event: "bidWon",
		adapter: "adtell",
		count: 5,
		wins: 5,
		cpmAvg: 1,
	},
	{
		day: "2026-12-13",
		event: "pageLoad",
		adapter: "",
		count: 3,
		wins: 0,
		cpmAvg: null,
	},
];

function serveTools(api: ApiMock): void {
	api.set(LIST, { status: HTTP_OK, body: { items: [AD] } });
	api.set(STATS, { status: HTTP_OK, body: statsAnswer([]) });
}

/** Left edge of the header's content: its first item, the logo link. */
async function headerEdge(page: Page): Promise<number> {
	const box = await page
		.getByRole("banner")
		.getByRole("link")
		.first()
		.boundingBox();
	if (!box) throw new Error("header logo has no box");
	return box.x;
}

async function leftOf(target: Locator): Promise<number> {
	await expect(target).toBeVisible();
	const box = await target.boundingBox();
	if (!box) throw new Error("target has no box");
	return box.x;
}

type EdgePage = {
	path: string;
	/** What is measured, so two rows on one page get their own test names. */
	what: string;
	signedIn: boolean;
	/** Extra answers the page needs, after the usual ones. */
	setup?: (api: ApiMock) => void;
	/** The first thing of the page's own content, in the main landmark. */
	target: (main: Locator) => Locator;
};

const EDGE_PAGES: EdgePage[] = [
	{
		path: "/",
		what: "feed title",
		signedIn: false,
		target: (main) => main.getByRole("heading", { level: 1 }),
	},
	{
		path: "/",
		what: "feed error box",
		signedIn: false,
		// A wrong shape is not retried, so the error shows at once
		setup: (api) => api.set(FEED, { status: HTTP_OK, body: { items: null } }),
		target: (main) =>
			main.getByRole("heading", { level: 1, name: "Couldn’t load the news" }),
	},
	{
		path: "/news/e2e-1",
		what: "story «Back to feed»",
		signedIn: false,
		// The page's end has the same link once more
		target: (main) => main.getByRole("link", { name: "Back to feed" }).first(),
	},
	{
		path: "/stats",
		what: "Stats title",
		signedIn: true,
		target: (main) => main.getByRole("heading", { level: 1 }),
	},
	{
		path: "/ads/mine",
		what: "My ads title",
		signedIn: true,
		target: (main) => main.getByRole("heading", { level: 1 }),
	},
	{
		path: "/ads/create",
		what: "Create ad title",
		signedIn: true,
		target: (main) => main.getByRole("heading", { level: 1 }),
	},
	{
		path: "/ads/demo",
		what: "Ad Demo title",
		signedIn: true,
		target: (main) => main.getByRole("heading", { level: 1 }),
	},
	{
		path: "/ads/demo",
		what: "Ad Demo «Preview slots»",
		signedIn: true,
		target: (main) => main.getByRole("heading", { name: "Preview slots" }),
	},
];

test.describe("page content starts at the header's content edge (DES14-9)", () => {
	for (const width of EDGE_WIDTHS) {
		for (const { path, what, signedIn, setup, target } of EDGE_PAGES) {
			test(`${path} ${what} at ${width}`, async ({ page, api }) => {
				await page.setViewportSize({ width, height: DESKTOP_HEIGHT });
				if (signedIn) await signIn(page, api);
				serveArticle(api);
				serveTools(api);
				setup?.(api);
				await page.goto(path);

				const content = await leftOf(target(page.getByRole("main")));
				expect(
					Math.abs(content - (await headerEdge(page))),
				).toBeLessThanOrEqual(EDGE_TOLERANCE_PX);
			});
		}
	}
});

test.describe("Ad Demo banner keeps its full size", () => {
	const CASES = [
		{ width: 768, banner: 728 },
		{ width: 770, banner: 728 },
		{ width: 1010, banner: 970 },
		{ width: 1024, banner: 970 },
	];
	for (const { width, banner } of CASES) {
		test(`${banner}×90 at ${width}`, async ({ page, api }) => {
			await page.setViewportSize({ width, height: DESKTOP_HEIGHT });
			await signIn(page, api);
			await page.goto("/ads/demo");

			const slot = page.locator("#ad-top-adtelligent");
			await expect(slot).toBeVisible();
			// The width the slot column gives it: the slot itself may already show the empty bar
			const column = await slot
				.locator("..")
				.evaluate((el) => el.parentElement?.clientWidth ?? 0);
			expect(column).toBeGreaterThanOrEqual(banner + SLOT_FRAME_PX);
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= window.innerWidth,
				),
			).toBe(true);
		});
	}
});

/**
 * Every visible button and link (or what `selector` picks) in `scope`, with its size and name.
 * Waits for the first one, so a check never passes with nothing measured; callers wait for the
 * last thing their scope renders before calling.
 */
async function targets(scope: Locator, selector = "a:visible, button:visible") {
	await expect(scope.locator(selector).first()).toBeVisible();
	return scope.locator(selector).evaluateAll((els) =>
		els.map((el) => {
			const r = el.getBoundingClientRect();
			return {
				name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim(),
				width: Math.round(r.width),
				height: Math.round(r.height),
			};
		}),
	);
}

function tooSmall(list: Awaited<ReturnType<typeof targets>>) {
	return list.filter(
		(t) => t.width < TOUCH_TARGET_PX || t.height < TOUCH_TARGET_PX,
	);
}

function tooShort(list: Awaited<ReturnType<typeof targets>>) {
	return list.filter((t) => t.height < TOUCH_TARGET_PX);
}

test.describe("touch targets are 44 px on a touch screen (DES14-13)", () => {
	test.use({ hasTouch: true, isMobile: true });

	for (const width of PHONE_AND_TABLET_WIDTHS) {
		test.describe(`at ${width}`, () => {
			test.use({ viewport: { width, height: DESKTOP_HEIGHT } });

			test("header, its menu and the theme buttons", async ({ page }) => {
				await page.goto("/");
				const banner = page.getByRole("banner");
				const menu = banner.getByRole("button", { name: "Menu", exact: true });
				expect(tooSmall(await targets(banner))).toEqual([]);

				await menu.click();
				const panel = page.getByRole("navigation", { name: "Main menu" });
				await expect(panel).toBeVisible();
				// Links and actions are full-width rows: only their height matters
				expect(tooShort(await targets(panel))).toEqual([]);
				expect(tooSmall(await targets(panel.locator("fieldset")))).toEqual([]);
			});

			test("both «Back to feed» on a story", async ({ page, api }) => {
				serveArticle(api);
				await page.goto("/news/e2e-1");
				const back = page.getByRole("link", { name: "Back to feed" });
				await expect(back).toHaveCount(2);
				for (const link of await back.all()) {
					const box = await link.boundingBox();
					expect(box?.height).toBeGreaterThanOrEqual(TOUCH_TARGET_PX);
				}
			});

			for (const { path, submit } of [
				{ path: "/register", submit: "Create account" },
				{ path: "/login", submit: "Sign in" },
			]) {
				test(`${path}: fields, the show-password button and buttons`, async ({
					page,
				}) => {
					await page.goto(path);
					const main = page.getByRole("main");
					await expect(
						main.getByRole("button", { name: submit, exact: true }),
					).toBeVisible();
					expect(tooShort(await targets(main, "input:visible"))).toEqual([]);
					expect(
						tooSmall(
							await targets(main, 'button[aria-label="Show password"]:visible'),
						),
					).toEqual([]);
					// A link inside a sentence («Already have an account? Sign in») is exempt (WCAG 2.5.8)
					expect(tooSmall(await targets(main, "button:visible"))).toEqual([]);
				});
			}

			test("a small button (Advertise «Try again»)", async ({ page, api }) => {
				api.set("GET /api/analytics/summary", {
					status: HTTP_BAD_REQUEST,
					body: {},
				});
				await page.goto("/advertise");
				const retry = page.getByRole("button", { name: "Try again" });
				await expect(retry).toBeVisible();
				const box = await retry.boundingBox();
				expect(box?.height).toBeGreaterThanOrEqual(TOUCH_TARGET_PX);
			});

			test("Stats: fields, the table controls and the open calendar", async ({
				page,
				api,
			}) => {
				await signIn(page, api);
				api.set(STATS, { status: HTTP_OK, body: statsAnswer(STATS_ROWS) });
				await page.goto("/stats");
				const main = page.getByRole("main");
				await expect(
					main.getByRole("button", { name: "Next page" }),
				).toBeVisible();
				if (width === PHONE_WIDTH)
					await main.getByRole("button", { name: "Filters" }).click();
				await expect(
					main.getByRole("textbox", { name: "Creative ID" }),
				).toBeVisible();
				expect(
					tooSmall(
						await targets(
							main,
							"button:visible, input:visible, select:visible",
						),
					),
				).toEqual([]);

				await main.getByRole("button", { name: /Dates \(UTC\)/ }).click();
				const calendar = page.getByRole("dialog");
				await expect(calendar).toBeVisible();
				// Seven day columns share a phone's width: only their height matters
				expect(tooShort(await targets(calendar, "button:visible"))).toEqual([]);
			});

			test("Stats saved views «Try again» after a failed load", async ({
				page,
				api,
			}) => {
				await signIn(page, api);
				serveTools(api);
				// 400 is not retried, so the error shows at once
				api.set(`GET ${SAVED_VIEWS}`, { status: HTTP_BAD_REQUEST, body: {} });
				await page.goto("/stats");
				const retry = page
					.getByTestId("saved-views")
					.getByRole("button", { name: "Try again", exact: true });
				await expect(retry).toBeVisible();
				const box = await retry.boundingBox();
				expect(box?.height).toBeGreaterThanOrEqual(TOUCH_TARGET_PX);
			});

			test("Ad Demo «Show event log»", async ({ page, api }) => {
				await signIn(page, api);
				await page.goto("/ads/demo");
				const toggle = page.getByRole("button", { name: "Show event log" });
				await expect(toggle).toBeVisible();
				const box = await toggle.boundingBox();
				expect(box?.height).toBeGreaterThanOrEqual(TOUCH_TARGET_PX);
			});

			test("My ads row buttons", async ({ page, api }) => {
				await signIn(page, api);
				serveTools(api);
				await page.goto("/ads/mine");
				const row = page.getByRole("row", { name: /Winter banner/ });
				await expect(row).toBeVisible();
				expect(tooShort(await targets(row))).toEqual([]);
			});
		});
	}
});

/** What the held session check answers: signed in by default. */
const SIGNED_IN_ANSWER = { status: HTTP_OK, body: USER };
/** Answers that end the check signed out: the session has expired, or the server is down. */
const SIGNED_OUT_ANSWERS = [
	{
		name: "an expired session",
		status: HTTP_UNAUTHORIZED,
		body: { error: "Unauthorized" },
	},
	{
		name: "a server that is down",
		status: HTTP_SERVICE_UNAVAILABLE,
		body: { error: "Service Unavailable" },
	},
];

/** Holds the session check open until `release` is called. Registered after the fixture's handler, so it answers /me first. */
async function holdSession(
	page: Page,
	answer: { status: number; body: unknown } = SIGNED_IN_ANSWER,
): Promise<() => void> {
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/api/auth/me", async (route) => {
		await held;
		await route.fulfill({
			status: answer.status,
			contentType: "application/json",
			body: JSON.stringify(answer.body),
		});
	});
	return release;
}

const HEADER_PAGES = [
	{ path: "/", signedIn: false },
	{ path: "/", signedIn: true },
	{ path: "/ads/mine", signedIn: true },
];

/** Every link and button in the header bar: left to right, none overlaps, none on a second line. */
async function expectOneRow(page: Page, width: number): Promise<void> {
	const banner = page.getByRole("banner");
	const boxes = await banner
		.locator("a:visible, button:visible")
		.evaluateAll((els) =>
			els
				.map((el) => {
					const r = el.getBoundingClientRect();
					return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
				})
				.sort((a, b) => a.left - b.left),
		);
	expect(boxes.length).toBeGreaterThan(0);
	const bar = await banner.boundingBox();
	if (!bar) throw new Error("header has no box");
	for (const [i, box] of boxes.entries()) {
		expect(box.top).toBeGreaterThanOrEqual(bar.y);
		expect(box.bottom).toBeLessThanOrEqual(bar.y + bar.height);
		if (i > 0) {
			expect(box.left + EDGE_TOLERANCE_PX).toBeGreaterThanOrEqual(
				boxes[i - 1].right,
			);
		}
	}
	expect(boxes[boxes.length - 1].right).toBeLessThanOrEqual(width);
}

test.describe("on a touch screen the header bar shows only where it fits", () => {
	test.use({ hasTouch: true, isMobile: true });

	for (const width of TOUCH_MENU_WIDTHS) {
		test(`at ${width} the menu button stands in for the bar`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: DESKTOP_HEIGHT });
			await signIn(page, api);
			serveTools(api);
			await page.goto("/ads/mine");
			const banner = page.getByRole("banner");
			const menu = banner.getByRole("button", { name: "Menu", exact: true });
			await expect(menu).toBeVisible();
			// CSS locators: a role query skips hidden elements and would pass on a missing one
			const bar = banner.locator('nav[aria-label="Advertiser"]');
			await expect(bar).toHaveCount(1);
			await expect(bar).toBeHidden();
			// The session is known, so the row below is the final one
			await expect(page.getByTestId("auth-placeholder")).toHaveCount(0);
			await expectOneRow(page, width);

			await menu.click();
			const panel = page.getByRole("navigation", { name: "Main menu" });
			await expect(
				panel.getByRole("button", { name: "Sign out" }),
			).toBeVisible();
			// The bar's own Sign out stays hidden: one in the header, the menu's
			await expect(
				banner.locator("button:visible", { hasText: "Sign out" }),
			).toHaveCount(1);
		});
	}

	for (const { path, signedIn } of HEADER_PAGES) {
		const who = signedIn ? "signed in" : "signed out";
		test(`${path} ${who} at ${XL_WIDTH}: one row, nothing overlaps`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width: XL_WIDTH, height: DESKTOP_HEIGHT });
			if (signedIn) await signIn(page, api);
			serveTools(api);
			await page.goto(path);
			const banner = page.getByRole("banner");
			await expect(
				banner.getByRole("navigation").getByRole("link").first(),
			).toBeVisible();
			await expect(page.getByTestId("auth-placeholder")).toHaveCount(0);
			await expectOneRow(page, XL_WIDTH);
		});
	}

	test("the session placeholder is as tall as the Sign out button", async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width: XL_WIDTH, height: DESKTOP_HEIGHT });
		await signIn(page, api);
		const release = await holdSession(page);
		await page.goto("/");
		const placeholder = page.getByTestId("auth-placeholder");
		await expect(placeholder).toBeVisible();
		const waiting = await placeholder.boundingBox();

		release();
		const signOut = page
			.getByRole("banner")
			.getByRole("button", { name: "Sign out" });
		await expect(signOut).toBeVisible();
		expect(waiting?.height).toBe((await signOut.boundingBox())?.height);
	});

	test("the header's sign-in area keeps its width when the session check ends (AFE-R72)", async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width: XL_WIDTH, height: DESKTOP_HEIGHT });
		await signIn(page, api);
		const release = await holdSession(page);
		await page.goto("/");
		const banner = page.getByRole("banner");
		await expect(banner.getByTestId("auth-placeholder")).toBeVisible();
		const actions = banner.getByTestId("header-actions");
		const waiting = await actions.boundingBox();

		release();
		await expect(
			banner.getByRole("button", { name: "Sign out" }),
		).toBeVisible();
		const after = await actions.boundingBox();
		expect(waiting).not.toBeNull();
		expect(after).not.toBeNull();
		expect(
			Math.abs((after?.width ?? 0) - (waiting?.width ?? 0)),
		).toBeLessThanOrEqual(SAME_WIDTH_PX);
	});

	test("an expired session: the guest buttons replace the placeholder, no Sign out", async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width: XL_WIDTH, height: DESKTOP_HEIGHT });
		// The hint says signed in, the server says no
		await signIn(page, api);
		api.set("GET /api/auth/me", {
			status: HTTP_UNAUTHORIZED,
			body: { error: "Unauthorized" },
		});
		await page.goto("/");
		const banner = page.getByRole("banner");
		await expect(
			banner.getByRole("link", { name: "Sign in", exact: true }),
		).toBeVisible();
		await expect(banner.getByTestId("auth-placeholder")).toHaveCount(0);
		await expect(banner.getByRole("button", { name: "Sign out" })).toHaveCount(
			0,
		);
	});
});

test.describe("the actions of the phone menu fit the screen", () => {
	test.use({ hasTouch: true, isMobile: true });

	// 105 %: the fonts of Linux and Android are wider than a Mac's
	for (const { width, stacked } of [
		{ width: 320, stacked: true },
		{ width: 360, stacked: true },
		{ width: PHONE_WIDTH, stacked: false },
	]) {
		test(`at ${width}, text at 105 %`, async ({ page }) => {
			await page.setViewportSize({ width, height: DESKTOP_HEIGHT });
			await page.goto("/");
			await page.evaluate(() => {
				document.documentElement.style.fontSize = "105%";
			});
			await page.getByRole("button", { name: "Menu", exact: true }).click();
			const menu = page.getByRole("navigation", { name: "Main menu" });
			const demo = menu.getByRole("button", { name: "Try the demo account" });
			await expect(demo).toBeVisible();
			const actions = await menu
				.getByTestId("header-actions")
				.locator("a, button")
				.evaluateAll((els) =>
					els.map((el) => el.getBoundingClientRect().right),
				);
			expect(Math.max(...actions)).toBeLessThanOrEqual(width);

			const theme = await menu.locator("fieldset").boundingBox();
			const signUp = await menu
				.getByRole("link", { name: "Sign up" })
				.boundingBox();
			expect(theme && signUp).toBeTruthy();
			if (!theme || !signUp) return;
			expect(signUp.y >= theme.y + theme.height).toBe(stacked);
		});
	}
});

test.describe("the open menu closes where the bar appears", () => {
	for (const { pointer, from, to } of [
		{ pointer: "touch", from: 1100, to: XL_WIDTH },
		{ pointer: "mouse", from: BELOW_LG_WIDTH, to: LG_WIDTH },
	]) {
		test.describe(pointer, () => {
			test.use({
				hasTouch: pointer === "touch",
				isMobile: pointer === "touch",
			});

			test(`${from} → ${to}`, async ({ page }) => {
				await page.setViewportSize({ width: from, height: DESKTOP_HEIGHT });
				await page.goto("/");
				await page
					.getByRole("banner")
					.getByRole("button", { name: "Menu", exact: true })
					.click();
				await expect(
					page.getByRole("navigation", { name: "Main menu" }),
				).toBeVisible();

				await page.setViewportSize({ width: to, height: DESKTOP_HEIGHT });
				// CSS locators: the panel is hidden there even while open, and a role query skips it
				await expect(page.locator('[aria-expanded="true"]')).toHaveCount(0);
				// …and the bar took its place
				await expect(
					page
						.getByRole("banner")
						.getByRole("navigation", { name: "Main", exact: true }),
				).toBeVisible();
				await expect(page.locator('nav[aria-label="Main menu"]')).toHaveCount(
					0,
				);
			});
		});
	}
});

test.describe("with a mouse every size stays as it was", () => {
	test.use({ viewport: { width: XL_WIDTH, height: DESKTOP_HEIGHT } });

	test("header actions, theme buttons, fields and buttons", async ({
		page,
	}) => {
		// The header on the feed: the sign-in pages leave out their own action
		await page.goto("/");
		const banner = page.getByRole("banner");
		await expect(banner.getByRole("link", { name: "Sign in" })).toBeVisible();
		const heights = async (loc: Locator) =>
			loc.evaluateAll((els) =>
				els.map((el) => Math.round(el.getBoundingClientRect().height)),
			);
		// Nav links and the Sign up / Sign in / demo actions; then the theme buttons
		expect(new Set(await heights(banner.locator("nav a:visible")))).toEqual(
			new Set([MOUSE_ACTION_PX]),
		);
		const actions = ["Sign up", "Sign in", "Try the demo account"].map(
			// The demo action is a button, the other two are links
			(name) =>
				banner.locator("a:visible, button:visible").filter({ hasText: name }),
		);
		for (const action of actions) {
			expect(await heights(action)).toEqual([MOUSE_ACTION_PX]);
		}
		expect(new Set(await heights(banner.locator("fieldset button")))).toEqual(
			new Set([MOUSE_THEME_PX]),
		);

		await page.goto("/register");
		const main = page.getByRole("main");
		await expect(
			main.getByRole("button", { name: /create account/i }),
		).toBeVisible();
		expect(new Set(await heights(main.locator("input:visible")))).toEqual(
			new Set([MOUSE_FIELD_PX]),
		);
		expect(
			await main
				.getByRole("button", { name: /create account/i })
				.evaluate((el) => Math.round(el.getBoundingClientRect().height)),
		).toBe(MOUSE_FIELD_PX);
	});
});

test.describe("opening a tool page while the session is checked (DES14-12)", () => {
	for (const width of [PHONE_WIDTH, XL_WIDTH]) {
		test(`/ads/mine at ${width}: header stays, the footer stays below, no jump`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: DESKTOP_HEIGHT });
			await signIn(page, api);
			serveTools(api);
			await trackShifts(page);
			const release = await holdSession(page);
			await page.goto("/ads/mine");

			await expect(page.getByText("Checking your session...")).toBeVisible();
			await expect(page.getByRole("banner")).toBeVisible();
			const footer = page.locator("footer");
			await expect(footer).toBeHidden();
			expect(
				await footer.evaluate((el) => el.getBoundingClientRect().top),
			).toBeGreaterThanOrEqual(DESKTOP_HEIGHT);

			release();
			await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
			await expect(
				page.getByRole("row", { name: /Winter banner/ }),
			).toBeVisible();
			expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);
		});
	}
});

/** Chrome marks shifts within 500 ms of a tap as `hadRecentInput` and leaves them out of CLS. */
const PAST_RECENT_INPUT_MS = 600;

test.describe("the phone menu opened while the session is checked", () => {
	test.use({ hasTouch: true, isMobile: true });

	test("the signed-in links take their places without moving the page", async ({
		page,
		api,
	}) => {
		await page.setViewportSize({ width: PHONE_WIDTH, height: DESKTOP_HEIGHT });
		await signIn(page, api);
		await trackShifts(page);
		const release = await holdSession(page);
		// No ads on this page: only the menu can move it
		await page.goto("/privacy");
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
		await page.getByRole("button", { name: "Menu", exact: true }).click();
		const panel = page.getByRole("navigation", { name: "Main menu" });
		const placeholders = panel.getByTestId("nav-placeholder");
		await expect(placeholders.first()).toBeVisible();
		// The words keep the size but are not seen
		await expect(placeholders.first().locator("span").last()).toHaveCSS(
			"visibility",
			"hidden",
		);
		const main = page.getByRole("main");
		const before = await main.evaluate((el) => el.getBoundingClientRect().top);
		// A shift right after the tap would not count as CLS and the check below would pass for nothing
		await page.waitForTimeout(PAST_RECENT_INPUT_MS);

		release();
		await expect(panel.getByRole("link", { name: "Stats" })).toBeVisible();
		await expect(placeholders).toHaveCount(0);
		const after = await main.evaluate((el) => el.getBoundingClientRect().top);
		expect(Math.abs(after - before)).toBeLessThanOrEqual(EDGE_TOLERANCE_PX);
		expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);
	});

	for (const answer of SIGNED_OUT_ANSWERS) {
		test(`${answer.name}: the places go, the guest buttons come`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({
				width: PHONE_WIDTH,
				height: DESKTOP_HEIGHT,
			});
			await signIn(page, api);
			const release = await holdSession(page, answer);
			await page.goto("/privacy");
			await page.getByRole("button", { name: "Menu", exact: true }).click();
			const panel = page.getByRole("navigation", { name: "Main menu" });
			await expect(panel.getByTestId("nav-placeholder").first()).toBeVisible();

			release();
			await expect(
				panel.getByRole("link", { name: "Sign in", exact: true }),
			).toBeVisible();
			await expect(panel.getByTestId("nav-placeholder")).toHaveCount(0);
			await expect(panel.getByRole("link", { name: "Stats" })).toHaveCount(0);
		});
	}
});

test.describe("the removed ad id (Privacy page)", () => {
	test("a returning browser loses the ad id older builds stored", async ({
		page,
	}) => {
		// Set before the app's own scripts run, as a visit to an older build would have left it
		await page.addInitScript(() => {
			if (window.top === window)
				localStorage.setItem("ad_uid", "old-random-id");
		});
		await page.goto("/privacy");
		await expect(
			page.getByRole("heading", { level: 1, name: "Privacy" }),
		).toBeVisible();

		expect(
			await page.evaluate(() => localStorage.getItem("ad_uid")),
		).toBeNull();
	});
});
