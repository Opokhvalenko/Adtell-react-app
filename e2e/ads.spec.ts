import type { Page, Request, Route } from "@playwright/test";
import { statsAnswer } from "../src/test/statsAnswer";
import {
	type ApiMock,
	expect,
	type MockResponse,
	signIn,
	test,
} from "./fixtures";
import {
	AD_WAIT_MS,
	INLINE_SLOT_ID,
	OWN_AD,
	ownAdAtAskedSize,
} from "./mockData";

/** The box slot asks for this size; the banner asks for a wide one. */
const BOX_SIZE = `${OWN_AD.w}x${OWN_AD.h}`;
/** Longer than the slot's empty-bar fallback (`DEFAULT_FALLBACK_MS` in AdSlot). */
const AUCTION_DONE_MS = 10_000;
/** Slower than the old 800 ms limit, with 0.7 s to spare under the new 2 s one (AFE-R77). */
const SLOW_AD_SERVER_MS = 1_300;
/**
 * How long Prebid's file is held in the slow-boot test: past the old 3 s empty-bar timer, well
 * before the new one (`DEFAULT_FALLBACK_MS` in AdSlot), as a cold Slow 4G load can take (AFE-R76).
 */
const SLOW_BOOT_MS = 3_200;
/** The Ad Demo tile with the average of all wins: keep in step with `AUCTION_TEXT.avgCpm`. */
const AVG_CPM_LABEL = "Avg winning CPM";
/** The longest word of the average label: it must stay on one line in a phone tile. */
const AVG_CPM_WORD = "winning";
/** The Ad Demo button once the page's own first auction ran: keep in step with `AD_DEMO_TEXT.runAgain`. */
const RUN_AGAIN = "Run again";
/** Adtelligent's auction endpoints (`ghb`, `ghb1`, `ghb2`), as Prebid's adapter calls them. */
const ADTELLIGENT_AUCTION =
	/^https:\/\/ghb\d?\.adtelligent\.com\/v2\/auction\//;
/** Bidmatic's auction endpoint, as its Prebid adapter calls it (blocked in e2e, see fixtures). */
const BIDMATIC_AUCTION = "https://adapter.bidmatic.io/bdm/auction";
/** Bidmatic's test source from Prebid's bidder page: the auction module sends it. */
const BIDMATIC_TEST_SOURCE = 886409;
/** The programmatic bid the mocked Adtelligent answers with. */
const PROGRAMMATIC_BID = { cpm: 1.25, w: 728, h: 90, cur: "USD" } as const;
/** The bid the mocked Bidmatic sends after our own ad has won the box. */
const LATE_BID = { cpm: 0.13, w: 300, h: 250, cur: "USD" } as const;
/** The narrowest phone the site supports. */
const PHONE_VIEWPORT = { width: 375, height: 812 };
/** Bids, Wins and the average CPM. */
const STAT_TILE_COUNT = 3;
/** An analytics event as the backend receives it: at least a string name. */
function isNamedEvent(value: unknown): value is { event: string } {
	return (
		typeof value === "object" &&
		value !== null &&
		"event" in value &&
		typeof value.event === "string"
	);
}

/** The two slots that ask only our own ad server (`HOUSE_SLOT_IDS` in placements.ts). */
const HOUSE_SLOT_IDS = ["ad-house-top", "ad-house-bottom"] as const;
/**
 * Pages with a form or private numbers: house slots only. `/login/` checks that the route, not the
 * address text, picks the slots.
 */
const HOUSE_PAGES = [
	{ path: "/login", signedIn: false },
	{ path: "/login/", signedIn: false },
	{ path: "/register", signedIn: false },
	{ path: "/privacy", signedIn: false },
	{ path: "/no-such-page", signedIn: false },
	{ path: "/stats", signedIn: true },
	{ path: "/ads/create", signedIn: true },
	{ path: "/ads/mine", signedIn: true },
] as const;
/** The smaller house banner's height (320×50): an empty slot never gets lower. */
const HOUSE_BANNER_MIN_HEIGHT = 50;
/** A cookie of this site that a house request must not carry (it asks as a guest). */
const SITE_COOKIE = { name: "e2e_session", value: "signed-in" };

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

/**
 * Our Prebid build: index.html does not load it. main.tsx preloads it on most first pages with ad slots
 * (`src/lib/ads/preload.ts`), and `ensurePrebid` runs it on any page with slots.
 */
const PREBID_PATH = "/prebid/prebid.js";
/** The ad module chunk (`virtual:ads-module`), built by Vite as `virtual_ads-module-<hash>.js`. */
const AD_MODULE_CHUNK = /\/virtual_ads-module-[^/]+\.js$/;

/** The Prebid file and the ad module, in the order the page asks for them. */
function recordAdRequests(page: Page): string[] {
	const requests: string[] = [];
	page.on("request", (request) => {
		const { pathname } = new URL(request.url());
		if (pathname === PREBID_PATH) requests.push("prebid");
		else if (AD_MODULE_CHUNK.test(pathname)) requests.push("ad module");
	});
	return requests;
}

/** Counts this page's requests for the Prebid file, from the first navigation on. */
function countPrebidRequests(page: Page): () => number {
	let count = 0;
	page.on("request", (request) => {
		if (new URL(request.url()).pathname === PREBID_PATH) count += 1;
	});
	return () => count;
}

/** What these specs read on the page: the bridge's ad API and Prebid's own global. */
type AdsWindow = Window & {
	__ads?: { initAds?: () => Promise<void> };
	pbjs?: { libLoaded?: boolean };
};

/**
 * Opens `path` and waits until the ad boot has had its say: the ad module is loaded, and one more
 * `initAds` (through the bridge) has returned, which only happens after it waited for slots or,
 * with slots, after the auction. No fixed wait: a load started by the boot or by a slot on the
 * page is caught; a load that something else starts much later would not be.
 */
async function openAndSettleAds(page: Page, path: string): Promise<void> {
	await Promise.all([
		page.waitForResponse((response) =>
			AD_MODULE_CHUNK.test(new URL(response.url()).pathname),
		),
		page.goto(path),
	]);
	await settleAds(page);
}

/** The bridge (imported by main.tsx) binds `__ads.initAds`; a missing one must fail, not pass. */
async function settleAds(page: Page): Promise<void> {
	await page.waitForFunction(
		() => typeof (window as AdsWindow).__ads?.initAds === "function",
	);
	await page.evaluate(async () => {
		const initAds = (window as AdsWindow).__ads?.initAds;
		if (!initAds) throw new Error("the ad bridge has no initAds");
		await initAds();
	});
}

const prebidLoaded = (page: Page): Promise<boolean> =>
	page.evaluate(() => (window as AdsWindow).pbjs?.libLoaded === true);

async function openAdDemo(page: Page, api: ApiMock): Promise<void> {
	await signIn(page, api);
	await page.goto("/ads/demo");
	await expect(
		page
			.getByRole("main")
			.getByRole("heading", { name: "Ad Demo", exact: true }),
	).toBeVisible();
}

type PartnerBid = { cpm: number; w: number; h: number; cur: string };

/** Answers a partner's auction request with one bid for `slotId`, as Adtelligent and Bidmatic do. */
function answerWithBid(
	page: Page,
	route: Route,
	slotId: string,
	bid: PartnerBid,
): Promise<void> {
	const body: unknown = route.request().postDataJSON();
	const requests =
		typeof body === "object" &&
		body !== null &&
		"BidRequests" in body &&
		Array.isArray(body.BidRequests)
			? body.BidRequests
			: [];
	const asked = requests.find(
		(r: unknown) =>
			typeof r === "object" &&
			r !== null &&
			"PlacementId" in r &&
			r.PlacementId === slotId,
	);
	const bids =
		typeof asked === "object" && asked !== null && "CallbackId" in asked
			? [
					{
						requestId: asked.CallbackId,
						cpm: bid.cpm,
						width: bid.w,
						height: bid.h,
						cur: bid.cur,
						cmpId: "e2e-programmatic",
						ad: "<p>Programmatic e2e ad</p>",
					},
				]
			: [];
	return route.fulfill({
		status: 200,
		contentType: "application/json",
		headers: {
			"access-control-allow-origin": new URL(page.url()).origin,
			"access-control-allow-credentials": "true",
		},
		body: JSON.stringify({ source: { aid: 0 }, bids }),
	});
}

type BidmaticSlot = { Aid: number; PlacementId: string };

/** The slots of one Bidmatic request: the adapter sends the `source` param as `Aid`, one entry per slot. */
function askedBidmaticSlots(request: Request): BidmaticSlot[] {
	const body: { BidRequests: BidmaticSlot[] } = request.postDataJSON();
	return body.BidRequests.map(({ Aid, PlacementId }) => ({ Aid, PlacementId }));
}

/** Every slot the page asks Bidmatic for from now on; the list grows as requests go out. */
function recordBidmaticSlots(page: Page): BidmaticSlot[] {
	const asked: BidmaticSlot[] = [];
	page.on("request", (request) => {
		if (request.url().startsWith(BIDMATIC_AUCTION))
			asked.push(...askedBidmaticSlots(request));
	});
	return asked;
}

test.describe("ads", () => {
	test("the event log of a real auction is lines of words, with JSON only in the open one", async ({
		page,
		api,
	}) => {
		api.set("GET /api/bid", boxOnly);
		await openAdDemo(page, api);
		await expect(
			slot(page, "ad-right-bidmatic").getByTitle("Advertisement", {
				exact: true,
			}),
		).toBeAttached({ timeout: AUCTION_DONE_MS });
		await page.getByRole("button", { name: "Show event log" }).click();

		const rows = page
			.getByRole("main")
			.locator("li", { has: page.locator("summary") });
		await expect(
			rows.filter({ hasText: "An AdTell ad won the 300×250 box with" }),
		).toHaveCount(1);
		for (const line of await rows.allTextContents()) {
			expect(line).toMatch(/^\d{2}:\d{2}:\d{2} · [A-Z][^{}_]+$/);
		}
		const won = rows.filter({ hasText: "An AdTell ad won" });
		await won.locator("summary").press("Enter");
		await expect(won.locator("pre")).toContainText('"adUnitCode"');
		await expect(rows.locator("pre")).toHaveCount(1);
		await won.locator("summary").press("Enter");
		await expect(rows.locator("pre")).toHaveCount(0);
	});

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
		// The table says who won and where, in words, with a visible Status column
		const table = page.getByRole("main").getByRole("table");
		await expect(
			table.getByRole("columnheader", { name: "Status", exact: true }),
		).toBeVisible();
		const ownRow = table
			.getByRole("row")
			.filter({ has: page.getByRole("rowheader", { name: "AdTell ad" }) });
		await expect(
			ownRow.getByText("300×250 box", { exact: true }),
		).toBeVisible();
		await expect(ownRow.getByText("Won", { exact: true })).toBeVisible();
		await expect(ownRow.getByText("Direct", { exact: true })).toBeVisible();
		// Only our server won, so the average is its CPM, not a dash
		const avgCpm = statTile(page, AVG_CPM_LABEL);
		await expect(avgCpm).toContainText(OWN_AD.cpm.toFixed(2));
		await expect(avgCpm).toContainText("USD");
		const sizes = api.calls
			.filter((c) => c.startsWith("GET /api/bid?"))
			.map((c) =>
				new URL(c.slice("GET ".length), "http://x").searchParams.get("size"),
			);
		expect(sizes).toContain(BOX_SIZE);
	});

	test("the 300×250 box asks Bidmatic through the real adapter, with the test source", async ({
		page,
		api,
	}) => {
		const bidmatic = page.waitForRequest((request) =>
			request.url().startsWith(BIDMATIC_AUCTION),
		);
		await openAdDemo(page, api);

		const request = await bidmatic;
		expect(request.method()).toBe("POST");
		expect(askedBidmaticSlots(request)).toEqual([
			{ Aid: BIDMATIC_TEST_SOURCE, PlacementId: "ad-right-bidmatic" },
		]);
		// The route handler records the block after the `request` event, so poll for it
		await expect
			.poll(() => api.blockedPartners)
			.toContain(new URL(BIDMATIC_AUCTION).hostname);
	});

	for (const path of ["/", "/news/e2e-1", "/about", "/advertise"]) {
		test(`on a phone ${path} asks Bidmatic for the inline slot only`, async ({
			page,
			api,
		}) => {
			// Only the story page asks for it; harmless elsewhere
			api.set("GET /api/article/e2e-1", {
				status: 200,
				body: { url: "https://news.example/1", html: "<p>Article body</p>" },
			});
			await page.setViewportSize(PHONE_VIEWPORT);
			const asked = recordBidmaticSlots(page);
			await openAndSettleAds(page, path);

			await expect.poll(() => asked.length).toBeGreaterThan(0);
			// A second auction may ask again (openAndSettleAds starts one), but never for another slot
			for (const slotAsked of asked)
				expect(slotAsked).toEqual({
					Aid: BIDMATIC_TEST_SOURCE,
					PlacementId: INLINE_SLOT_ID,
				});
		});
	}

	test("a Bidmatic bid that comes after our ad has won the box does not take the win away", async ({
		page,
		api,
	}) => {
		api.set("GET /api/bid", boxOnly);
		const table = page.getByRole("main").getByRole("table");
		const row = (bidder: string) =>
			table
				.getByRole("row")
				.filter({ has: page.getByRole("rowheader", { name: bidder }) });
		const ownWin = row("AdTell ad").getByText("Won", { exact: true });
		await page.route(BIDMATIC_AUCTION, async (route) => {
			await ownWin.waitFor();
			await answerWithBid(page, route, "ad-right-bidmatic", LATE_BID);
		});
		await openAdDemo(page, api);

		await expect(
			row("Bidmatic").getByText("Lost to an AdTell ad", { exact: true }),
		).toBeVisible({ timeout: AUCTION_DONE_MS });
		await expect(ownWin).toBeVisible();
		await expect(statTile(page, "Wins")).toHaveText("1");
		await expect(statTile(page, AVG_CPM_LABEL)).toContainText(
			OWN_AD.cpm.toFixed(2),
		);
	});

	test("a programmatic win counts in the average CPM and its currency fits a phone tile", async ({
		page,
		api,
	}) => {
		api.set("GET /api/bid", boxOnly);
		// Wins over the fixture's partner block: page routes are checked before context routes.
		// The adapter posts text/plain (a simple CORS request), so there is no preflight to answer.
		await page.route(ADTELLIGENT_AUCTION, (route) =>
			answerWithBid(page, route, "ad-top-adtelligent", PROGRAMMATIC_BID),
		);
		await openAdDemo(page, api);

		await expect(statTile(page, "Wins")).toHaveText("2", {
			timeout: AUCTION_DONE_MS,
		});
		// One direct-sold win, one programmatic: the average counts both
		const avgCpm = statTile(page, AVG_CPM_LABEL);
		await expect(avgCpm).toContainText(
			((OWN_AD.cpm + PROGRAMMATIC_BID.cpm) / 2).toFixed(2),
		);
		await expect(avgCpm).toContainText(PROGRAMMATIC_BID.cur);
		// The «Direct» chip marks only the own server's win, not the programmatic one
		const table = page.getByRole("main").getByRole("table");
		await expect(table.getByText("Direct", { exact: true })).toHaveCount(1);
		const programmaticWin = table
			.getByRole("row")
			.filter({
				has: page.getByRole("rowheader", { name: "Adtelligent", exact: true }),
			})
			.filter({ has: page.getByText("Won", { exact: true }) });
		await expect(programmaticWin).toHaveCount(1);
		await expect(
			programmaticWin.getByText("Direct", { exact: true }),
		).toHaveCount(0);

		// The average and its currency fit the narrowest tile, not "3.13 U…"
		await page.setViewportSize(PHONE_VIEWPORT);
		expect(await avgCpm.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
			false,
		);
		// The label takes the lines it needs instead of being cut to «Avg winni…»
		const label = page
			.getByRole("main")
			.getByRole("term")
			.filter({ hasText: AVG_CPM_LABEL });
		expect(
			await label.evaluate(
				(el) =>
					el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight,
			),
		).toBe(false);
		// Whole words only: the label's longest word is not split across two lines
		expect(
			// The word is passed in: the function runs in the page, not here
			await label.evaluate((el, word) => {
				const text = el.firstChild;
				const start = el.textContent?.indexOf(word) ?? -1;
				if (!(text instanceof Text) || start < 0) return -1;
				const range = document.createRange();
				range.setStart(text, start);
				range.setEnd(text, start + word.length);
				return range.getClientRects().length;
			}, AVG_CPM_WORD),
		).toBe(1);
		// The three values share one row, however many lines a label takes
		const tops = await page
			.getByRole("main")
			.locator("dl > div > dd:first-of-type")
			.evaluateAll((els) =>
				els.map((el) => Math.round(el.getBoundingClientRect().top)),
			);
		expect(tops).toHaveLength(STAT_TILE_COUNT);
		expect(new Set(tops).size).toBe(1);
	});

	test("a creative with an inline script runs in the ad frame, isolated from the site", async ({
		page,
		api,
		violations,
	}) => {
		// Inline only: the run is offline, a <script src> to another host would fail it
		const scripted = `<p id="out">waiting</p><script>
			const out = [];
			try { parent.document.title; out.push("parent:open"); } catch { out.push("parent:blocked"); }
			try { document.cookie; out.push("cookie:open"); } catch { out.push("cookie:blocked"); }
			try { localStorage.length; out.push("storage:open"); } catch { out.push("storage:blocked"); }
			document.getElementById("out").textContent = out.join(" ");
		</script>`;
		api.set("GET /api/bid", (request) =>
			boxOnly(request).status === 200
				? { status: 200, body: { ...OWN_AD, adm: scripted } }
				: { status: 204 },
		);
		await openAdDemo(page, api);

		const frame = slot(page, "ad-right-bidmatic").getByTitle("Advertisement", {
			exact: true,
		});
		await expect(frame).toHaveAttribute("src", "/ad-frame.html", {
			timeout: AUCTION_DONE_MS,
		});
		const inside = page.frameLocator("#ad-right-bidmatic iframe");
		await expect(inside.locator("#out")).toHaveText(
			"parent:blocked cookie:blocked storage:blocked",
		);
		// The rendered answer arrived: the win is counted once
		await expect(statTile(page, "Wins")).toHaveText("1");

		// Same scheme as the frame element and a see-through canvas: no white edge on dark pages
		const look = await inside.locator("html").evaluate((html) => ({
			scheme: getComputedStyle(html).colorScheme,
			background: getComputedStyle(document.body).backgroundColor,
			origin: window.origin,
		}));
		expect(look).toEqual({
			scheme: "light",
			background: "rgba(0, 0, 0, 0)",
			origin: "null",
		});
		expect(violations).toEqual([]);
	});

	test("the ad frame page opened on its own renders nothing and is sandboxed by its CSP", async ({
		page,
	}) => {
		const response = await page.goto("/ad-frame.html");
		expect(response?.headers()["content-security-policy"]).toMatch(
			/(^|;\s*)sandbox allow-scripts/,
		);
		expect(await page.evaluate(() => window.origin)).toBe("null");
		// The whole protocol from the page itself: not a frame, so it must write nothing
		await page.evaluate(() => {
			const { port1, port2 } = new MessageChannel();
			window.postMessage("adtell:ad-frame:connect", "*", [port2]);
			port1.postMessage('<p id="leak">leak</p>');
		});
		await expect(page.locator("#leak")).toHaveCount(0);
	});

	test("the ad frame writes one creative, answers once, and a creative cannot answer for it", async ({
		page,
	}) => {
		await page.goto("/");
		// The creative patches MessagePort before the frame answers: a frame that did not bind
		// its port first would send these fake answers too
		const creative = `<p id="one">one</p><script>
			const post = MessagePort.prototype.postMessage;
			MessagePort.prototype.postMessage = function (...args) {
				post.call(this, "adtell:ad-frame:rendered");
				return post.apply(this, args);
			};
		</script>`;
		const answers = await page.evaluate(
			async ({ doc, sandbox }) => {
				const frame = document.createElement("iframe");
				frame.setAttribute("sandbox", sandbox);
				frame.id = "probe-frame";
				frame.src = "/ad-frame.html";
				const got: unknown[] = [];
				const { port1, port2 } = new MessageChannel();
				port1.onmessage = (event) => got.push(event.data);
				frame.addEventListener(
					"load",
					() => {
						frame.contentWindow?.postMessage("adtell:ad-frame:connect", "*", [
							port2,
						]);
						port1.postMessage(doc);
						// A second document must be ignored
						port1.postMessage('<p id="two">two</p>');
					},
					{ once: true },
				);
				document.body.append(frame);
				await new Promise((resolve) => setTimeout(resolve, 1500));
				return got;
			},
			{
				doc: creative,
				sandbox: "allow-scripts allow-popups allow-popups-to-escape-sandbox",
			},
		);
		expect(answers).toEqual(["adtell:ad-frame:rendered"]);
		const inside = page.frameLocator("#probe-frame");
		await expect(inside.locator("#one")).toHaveText("one");
		await expect(inside.locator("#two")).toHaveCount(0);
	});

	test("a direct-sold ad that the ad server sends after 1.3 s still fills the slot (AFE-R77)", async ({
		page,
		api,
	}) => {
		// As the real server: a line item for the box, 204 for the banner, both late
		api.set("GET /api/bid", (request) => ({
			...boxOnly(request),
			gate: new Promise<void>((resolve) =>
				setTimeout(resolve, SLOW_AD_SERVER_MS),
			),
		}));
		await page.goto("/");

		const box = slot(page, "ad-right-bidmatic");
		await expect(box.getByTitle("Advertisement", { exact: true })).toBeAttached(
			{ timeout: AUCTION_DONE_MS },
		);
		await expect(
			page
				.frameLocator("#ad-right-bidmatic iframe")
				.getByText("Own e2e ad", { exact: true }),
		).toBeVisible();
		await expect(box.getByText("No ad right now", { exact: true })).toHaveCount(
			0,
		);
	});

	test("an ad that boots slowly never shows the empty bar before it (AFE-R76)", async ({
		page,
		api,
	}) => {
		api.set("GET /api/bid", boxOnly);
		// Top frame only: an init script also runs in the ad frames
		await page.addInitScript(() => {
			if (window !== window.top) return;
			const seen = { bar: false };
			Object.assign(window, { __emptyBarSeen: seen });
			new MutationObserver(() => {
				const box = document.getElementById("ad-right-bidmatic");
				if (box?.textContent?.includes("No ad right now")) seen.bar = true;
			}).observe(document, {
				subtree: true,
				childList: true,
				characterData: true,
			});
		});
		let release = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		await page.route(`**${PREBID_PATH}`, async (route) => {
			await held;
			await route.continue();
		});
		await page.goto("/");
		const box = slot(page, "ad-right-bidmatic");
		await expect(box).toBeVisible();

		// The slot has been on screen longer than the old timer; only now Prebid arrives
		await page.waitForTimeout(SLOW_BOOT_MS);
		release();

		await expect(box.getByTitle("Advertisement", { exact: true })).toBeAttached(
			{ timeout: AUCTION_DONE_MS },
		);
		expect(
			await page.evaluate(
				() =>
					(window as Window & { __emptyBarSeen?: { bar: boolean } })
						.__emptyBarSeen?.bar,
			),
		).toBe(false);
	});

	test("an ad module that never loads still leaves the empty bar, not a blank box", async ({
		page,
	}) => {
		await page.route(AD_MODULE_CHUNK, (route) => route.abort());
		await page.goto("/");
		await expect(
			slot(page, "ad-top-adtelligent").getByText("No ad right now", {
				exact: true,
			}),
		).toBeVisible({ timeout: AUCTION_DONE_MS });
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

	test("a guest on /news never downloads Prebid", async ({ page }) => {
		const prebidRequests = countPrebidRequests(page);
		await openAndSettleAds(page, "/news");
		expect(prebidRequests()).toBe(0);
		expect(await prebidLoaded(page)).toBe(false);
	});

	for (const { path, signedIn } of HOUSE_PAGES) {
		test(`${path} shows two house ads from our own server: no partner, no Prebid, no cookie`, async ({
			page,
			api,
			baseURL,
		}) => {
			if (signedIn) await signIn(page, api);
			// The tools ask for their own rows as they open; an empty answer keeps them quiet
			api.set("GET /api/analytics/stats", {
				status: 200,
				body: statsAnswer([]),
			});
			api.set("GET /api/adserver/line-items", {
				status: 200,
				body: { items: [] },
			});
			api.set("GET /api/bid", ownAdAtAskedSize);
			await page.context().addCookies([{ ...SITE_COOKIE, url: baseURL ?? "" }]);
			const bidCookies: Array<string | undefined> = [];
			page.on("request", (request) => {
				if (new URL(request.url()).pathname !== "/api/bid") return;
				void request.allHeaders().then((h) => bidCookies.push(h.cookie));
			});
			const prebidRequests = countPrebidRequests(page);

			await openAndSettleAds(page, path);

			for (const id of HOUSE_SLOT_IDS) {
				await expect(
					page.frameLocator(`#${id} iframe`).getByText("Own e2e ad", {
						exact: true,
					}),
				).toBeVisible({ timeout: AD_WAIT_MS });
			}
			expect(api.count("GET /api/bid")).toBe(HOUSE_SLOT_IDS.length);
			expect(bidCookies).toEqual([undefined, undefined]);
			expect(prebidRequests()).toBe(0);
			expect(await prebidLoaded(page)).toBe(false);
			expect(api.blockedPartners).toEqual([]);
		});
	}

	for (const status of [204, 500]) {
		test(`a house slot whose ad server answers ${status} says «No ad right now» at full size`, async ({
			page,
			api,
		}) => {
			api.set("GET /api/bid", { status });
			await openAndSettleAds(page, "/login");

			for (const id of HOUSE_SLOT_IDS) {
				await expect(
					slot(page, id).getByText("No ad right now", { exact: true }),
				).toBeVisible({ timeout: AD_WAIT_MS });
				const box = await slot(page, id).boundingBox();
				// The banner keeps its height: nothing under it moves
				expect(box?.height ?? 0).toBeGreaterThanOrEqual(
					HOUSE_BANNER_MIN_HEIGHT,
				);
			}
		});
	}

	test("the feed downloads Prebid exactly once", async ({ page }) => {
		const prebidRequests = countPrebidRequests(page);
		await openAndSettleAds(page, "/");
		expect(prebidRequests()).toBe(1);
		expect(await prebidLoaded(page)).toBe(true);
	});

	for (const path of ["/", "/news/e2e-1", "/about"]) {
		test(`a first load of ${path} starts the Prebid download before the ad module, once`, async ({
			page,
			api,
		}) => {
			// Only the article page asks for it; harmless on the feed
			api.set("GET /api/article/e2e-1", {
				status: 200,
				body: { url: "https://news.example/1", html: "<p>Article body</p>" },
			});
			const requests = recordAdRequests(page);
			await openAndSettleAds(page, path);

			// Without the preload the ad module asks for the file, so it would come second; a second
			// "prebid" would be the later <script> not reusing the preloaded response
			expect(requests).toEqual(["prebid", "ad module"]);
			await expect(
				page.locator(`link[rel="preload"][href="${PREBID_PATH}"]`),
			).toHaveCount(1);
			expect(await prebidLoaded(page)).toBe(true);
		});
	}

	test("a first load of /advertise downloads Prebid once, after the ad module, and runs the auction", async ({
		page,
		api,
	}) => {
		const requests = recordAdRequests(page);
		await openAndSettleAds(page, "/advertise");
		expect(requests).toEqual(["ad module", "prebid"]);
		await expect
			.poll(() => api.blockedPartners)
			.toContain(new URL(BIDMATIC_AUCTION).hostname);
	});

	test("leaving the feed for /login right after the first load keeps one Prebid download and no page error", async ({
		page,
	}) => {
		const pageErrors: Error[] = [];
		page.on("pageerror", (error) => pageErrors.push(error));
		const prebidRequests = countPrebidRequests(page);
		await page.goto("/");
		await page
			.getByRole("banner")
			.getByRole("link", { name: "Sign in", exact: true })
			.click();
		await expect(page).toHaveURL("/login");
		await settleAds(page);
		await expect(
			page
				.getByRole("main")
				.getByRole("heading", { name: "Sign in", exact: true }),
		).toBeVisible();
		// The preloaded file is the only download, whether or not the boot found the feed's slots
		expect(prebidRequests()).toBe(1);
		expect(pageErrors).toEqual([]);
	});

	test("a cold Ad Demo downloads Prebid once on open, runs its auction, and Run again runs", async ({
		page,
		api,
	}) => {
		api.set("GET /api/bid", boxOnly);
		const prebidRequests = countPrebidRequests(page);
		await openAdDemo(page, api);
		const runAgain = page.getByRole("button", { name: RUN_AGAIN, exact: true });
		await expect(runAgain).toBeEnabled({ timeout: AUCTION_DONE_MS });
		expect(prebidRequests()).toBe(1);
		expect(await prebidLoaded(page)).toBe(true);

		const bidCalls = () =>
			api.calls.filter((c) => c.startsWith("GET /api/bid?")).length;
		const bidsBefore = bidCalls();
		await runAgain.press("Enter");
		// The first auction already filled the box, so only new requests prove the click ran one
		await expect.poll(bidCalls).toBeGreaterThan(bidsBefore);
		// The button comes back once the run is queued (not when its bids are in): no error, no second download
		await expect(runAgain).toBeEnabled({ timeout: AUCTION_DONE_MS });
		// A button that was `disabled` meanwhile would have dropped the keyboard focus
		await expect(runAgain).toBeFocused();
		await expect(
			page.getByText("The auction did not finish. Try again."),
		).toHaveCount(0);
		expect(prebidRequests()).toBe(1);
	});

	test("a blocked Prebid file on Ad Demo offers «Reload page», not «Initializing…»", async ({
		page,
		api,
	}) => {
		await page.route(
			(url) => url.pathname === PREBID_PATH,
			(route) => route.abort("blockedbyclient"),
		);
		await openAdDemo(page, api);

		await expect(
			page.getByText(
				"The ad module did not load. Reload the page to try again.",
				{ exact: true },
			),
		).toBeVisible({ timeout: AUCTION_DONE_MS });
		await expect(
			page.getByRole("button", { name: "Reload page", exact: true }),
		).toBeEnabled();
		await expect(page.getByText("Initializing…", { exact: true })).toHaveCount(
			0,
		);
	});

	test("from /login to the feed in the app, Prebid is downloaded then, once", async ({
		page,
	}) => {
		const prebidRequests = countPrebidRequests(page);
		await openAndSettleAds(page, "/login");
		expect(prebidRequests()).toBe(0);

		// The desktop menu: the project viewport is wider than the `lg` breakpoint
		await page
			.getByRole("navigation", { name: "Main", exact: true })
			.getByRole("link", { name: "News", exact: true })
			.click();
		await expect(page).toHaveURL("/");
		// The navigation itself must start the download, before any manual initAds below: either the
		// boot's own initAds is still waiting for slots and finds the feed's, or boot is over and
		// useAuctionForSlots asks for the auction
		await expect.poll(prebidRequests, { timeout: AUCTION_DONE_MS }).toBe(1);
		await settleAds(page);
		expect(prebidRequests()).toBe(1);
		expect(await prebidLoaded(page)).toBe(true);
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
			.toEqual(expect.arrayContaining(["pageLoad", "adModuleLoad"]));
		// A second pageLoad (the old duplicate pipeline) would land within 2 s of the first
		await page.waitForTimeout(DUPLICATE_WINDOW_MS);
		expect(events.filter((e) => e === "pageLoad")).toHaveLength(1);
		expect(events.filter((e) => e === "adModuleLoad")).toHaveLength(1);
	});
});
