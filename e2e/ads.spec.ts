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
/** The narrowest phone the site supports. */
const PHONE_VIEWPORT = { width: 375, height: 812 };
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

		// The average and its currency fit the narrowest tile, not "1.00 U…"
		await page.setViewportSize(PHONE_VIEWPORT);
		const avgCpm = statTile(page, "Avg winning CPM");
		await expect(avgCpm).toContainText("USD");
		expect(await avgCpm.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
			false,
		);
		const sizes = api.calls
			.filter((c) => c.startsWith("GET /api/bid?"))
			.map((c) =>
				new URL(c.slice("GET ".length), "http://x").searchParams.get("size"),
			);
		expect(sizes).toContain(BOX_SIZE);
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
