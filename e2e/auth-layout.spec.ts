import type { Page } from "@playwright/test";
import { CLS_LIMIT, expect, readShifts, test, trackShifts } from "./fixtures";

/** A common Android phone (Moto G Power class), the width Lighthouse mobile measures at. */
const PHONE = { width: 412, height: 823 };
/** A laptop screen: two columns, the bottom banner on the first screen. */
const DESKTOP = { width: 1440, height: 900 };
/** The page loader's words (`Loader.tsx`; e2e cannot import a `.tsx` file). */
const LOADER_LABEL = "Loading…";

const FORM_PAGES = [
	{ path: "/login", chunk: "LoginForm", button: /sign in/i },
	// Sent here from a page that needs sign-in: the form has one more line, the continue notice
	{ path: "/login?next=%2Fstats", chunk: "LoginForm", button: /sign in/i },
	{ path: "/register", chunk: "RegisterForm", button: /create account/i },
] as const;

/** Holds the form's lazy chunk until the test lets it go, so the loader paints first. */
async function holdChunk(page: Page, chunk: string): Promise<() => void> {
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(`**/assets/${chunk}-*.js`, async (route) => {
		await held;
		await route.continue();
	});
	return release;
}

/**
 * Chrome marks shifts within 500 ms of an input as `hadRecentInput` and leaves them out of CLS.
 * Playwright's phone emulation sends one about 50 ms into the page, which a visitor never does.
 */
const PAST_RECENT_INPUT_MS = 600;

/** Lets the loader paint, and lets the page outlive the emulation input, so a jump is counted. */
async function loaderOnScreen(page: Page): Promise<void> {
	await page.waitForFunction(
		(ms) => performance.now() > ms,
		PAST_RECENT_INPUT_MS,
	);
	await page.evaluate(
		() =>
			new Promise((done) =>
				requestAnimationFrame(() => requestAnimationFrame(() => done(null))),
			),
	);
}

/** Box edges are fractional after layout: one pixel either way is the same edge. */
const EDGE_TOLERANCE_PX = 1;

/**
 * Opens a form page with its chunk held, then lets the form in; the page must not move.
 * The card's top must stay put. From `lg` its height must stay too: a small growth in a centred
 * column scores under the CLS limit, but the visitor still sees the form slide.
 */
async function expectFormInPlace(
	page: Page,
	viewport: { width: number; height: number },
	{ path, chunk, button }: (typeof FORM_PAGES)[number],
	keepsHeight: boolean,
): Promise<void> {
	await page.setViewportSize(viewport);
	await trackShifts(page);
	const release = await holdChunk(page, chunk);
	await page.goto(path);
	const main = page.getByRole("main");
	await expect(main.getByText(LOADER_LABEL, { exact: true })).toBeVisible();
	await loaderOnScreen(page);
	// The chunk is still held: a glob that stopped matching would measure the form twice
	await expect(main.getByRole("button", { name: button })).toHaveCount(0);
	const card = main.locator(".card");
	const before = await card.boundingBox();

	release();
	await expect(main.getByRole("button", { name: button })).toBeVisible();
	expect(await readShifts(page)).toBeLessThanOrEqual(CLS_LIMIT);
	const after = await card.boundingBox();
	if (!before || !after) throw new Error("the form card has no box");
	expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(EDGE_TOLERANCE_PX);
	if (keepsHeight) {
		expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(
			EDGE_TOLERANCE_PX,
		);
	}
}

test.describe("the sign-in and sign-up forms load in place on a phone", () => {
	test.use({ hasTouch: true, isMobile: true });

	for (const form of FORM_PAGES) {
		test(`${form.path} at ${PHONE.width} px: the form replaces the loader without moving the page`, async ({
			page,
		}) => {
			await expectFormInPlace(page, PHONE, form, false);
		});
	}
});

test.describe("the sign-in and sign-up forms load in place on a laptop", () => {
	for (const form of FORM_PAGES) {
		test(`${form.path} at ${DESKTOP.width} px: the form replaces the loader without moving the page`, async ({
			page,
		}) => {
			await expectFormInPlace(page, DESKTOP, form, true);
		});
	}
});

/** iPhone SE: the visible part of the page in Safari, with its bars on the screen. */
const SMALL_PHONE = { width: 375, height: 553 };

test.describe("the demo account is offered on the first screen of a small phone", () => {
	test.use({ hasTouch: true, isMobile: true, viewport: SMALL_PHONE });

	for (const path of ["/login", "/login?next=%2Fstats"]) {
		test(`${path}: the button is seen without scrolling, under the ad`, async ({
			page,
		}) => {
			await page.goto(path);
			await expect(page.locator("#ad-house-top")).toBeInViewport({ ratio: 1 });
			await expect(
				page
					.getByRole("main")
					.getByRole("button", { name: "Try the demo account", exact: true }),
			).toBeInViewport({ ratio: 1 });
		});
	}
});
