import type { Page, Request } from "@playwright/test";
import {
	type ApiMock,
	expect,
	type MockResponse,
	signIn,
	test,
} from "./fixtures";
import { OWN_AD } from "./mockData";

/** The box slot asks for this size; the banner asks for a wide one. */
const BOX_SIZE = `${OWN_AD.w}x${OWN_AD.h}`;
/** Longer than the auction (500 ms bidder timeout) plus the slot's 3 s empty-bar fallback. */
const AUCTION_DONE_MS = 10_000;
/** An analytics event as the backend receives it: at least a string name. */
function isNamedEvent(value: unknown): value is { event: string } {
	return (
		typeof value === "object" &&
		value !== null &&
		"event" in value &&
		typeof value.event === "string"
	);
}

/** Longer than both analytics flush delays the app ever had (1.5 s and 2 s). */
const DUPLICATE_WINDOW_MS = 3_000;

/** The own ad server has a direct-sold ad for the box only; the banner gets "no ad" (204). */
function boxOnly(request: Request): MockResponse {
	const size = new URL(request.url()).searchParams.get("size");
	return size === BOX_SIZE ? { status: 200, body: OWN_AD } : { status: 204 };
}

function slot(page: Page, id: string) {
	return page.locator(`#${id}`);
}

/** The value of one stat tile on the Ad Demo page (`<dt>` label, `<dd>` value). */
function statTile(page: Page, label: string) {
	return page
		.getByRole("main")
		.locator("dl > div")
		.filter({ has: page.getByText(label, { exact: true }) })
		.getByRole("definition")
		.first();
}

async function openAdDemo(page: Page, api: ApiMock): Promise<void> {
	await signIn(page, api);
	await page.goto("/ads/demo");
	await expect(
		page
			.getByRole("main")
			.getByRole("heading", { name: "Ad Demo", exact: true }),
	).toBeVisible();
}

test.describe("ads", () => {
	test("a direct-sold ad renders in a sandboxed frame and counts as one win", async ({
		page,
		api,
	}) => {
		api.set("GET /api/bid", boxOnly);
		await openAdDemo(page, api);

		const box = slot(page, "ad-right-bidmatic");
		const frame = box.getByTitle("Advertisement", { exact: true });
		await expect(frame).toBeAttached({ timeout: AUCTION_DONE_MS });

		// The creative is untrusted HTML: scripts may run, but never as this site
		const sandbox = await frame.getAttribute("sandbox");
		// No attribute at all would be the worst case: assert it is there and has the right tokens
		expect(sandbox).not.toBeNull();
		const tokens = (sandbox ?? "").split(/\s+/);
		expect(tokens).toContain("allow-scripts");
		expect(tokens).not.toContain("allow-same-origin");
		await expect(
			page
				.frameLocator("#ad-right-bidmatic iframe")
				.getByText("Own e2e ad", { exact: true }),
		).toBeVisible();

		// The banner had no ad: the empty bar, not a blank hole
		await expect(
			slot(page, "ad-top-adtelligent").getByText("No ad right now", {
				exact: true,
			}),
		).toBeVisible({ timeout: AUCTION_DONE_MS });

		await expect(statTile(page, "Wins")).toHaveText("1");
		const sizes = api.calls
			.filter((c) => c.startsWith("GET /api/bid?"))
			.map((c) =>
				new URL(c.slice("GET ".length), "http://x").searchParams.get("size"),
			);
		expect(sizes).toContain(BOX_SIZE);
	});

	test("with no ad from any source every slot shows the empty bar", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(
			slot(page, "ad-top-adtelligent").getByText("No ad right now", {
				exact: true,
			}),
		).toBeVisible({ timeout: AUCTION_DONE_MS });
		await expect(
			slot(page, "ad-top-adtelligent").getByTitle("Advertisement"),
		).toHaveCount(0);
	});

	test("page analytics reach the site's own /api as a JSON batch", async ({
		page,
		api,
	}) => {
		const events: string[] = [];
		api.set("POST /api/analytics/events", (request) => {
			const batch: unknown = request.postDataJSON();
			if (Array.isArray(batch)) {
				for (const e of batch) if (isNamedEvent(e)) events.push(e.event);
			}
			return { status: 204 };
		});
		await page.goto("/");
		await expect
			.poll(() => events, { timeout: AUCTION_DONE_MS })
			.toContain("pageLoad");
		// A second pageLoad (the old duplicate pipeline) would land within 2 s of the first
		await page.waitForTimeout(DUPLICATE_WINDOW_MS);
		expect(events.filter((e) => e === "pageLoad")).toHaveLength(1);
	});
});
