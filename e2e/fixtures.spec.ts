import { expect, test } from "./fixtures";

/** The fixture is the safety net of every other spec: prove it catches what it must. */
test.describe("network fixture", () => {
	test("records an unmocked backend path and answers it with 501", async ({
		page,
		violations,
	}) => {
		await page.goto("/");
		const status = await page.evaluate(
			async () => (await fetch("/api/not-mocked")).status,
		);
		expect(status).toBe(501);
		expect(violations).toEqual(["unmocked backend path: GET /api/not-mocked"]);
		violations.length = 0;
	});

	test("answers story pictures from the table, and records one it does not hold", async ({
		page,
		violations,
	}) => {
		await page.goto("/");
		// As an image, the way the feed loads it (the CSP allows `img-src https:`, not `fetch`)
		const results = await page.evaluate(async () => {
			const load = (url: string) =>
				new Promise<string>((resolve) => {
					const image = new Image();
					image.onload = () => resolve("load");
					image.onerror = () => resolve("error");
					image.src = url;
				});
			return [
				await load("https://img.example/1.png"),
				await load("https://img.example/missing.png"),
			];
		});
		expect(results).toEqual(["load", "error"]);
		expect(violations).toEqual([
			"unmocked story picture: GET https://img.example/missing.png",
		]);
		violations.length = 0;
	});

	test("records an /uploads path too, not only /api", async ({
		page,
		violations,
	}) => {
		await page.goto("/");
		await page.evaluate(async () => {
			await fetch("/uploads/x.png");
		});
		expect(violations).toEqual(["unmocked backend path: GET /uploads/x.png"]);
		violations.length = 0;
	});

	test("blocks and records a request to another host", async ({
		page,
		violations,
	}) => {
		await page.goto("/");
		const failed = await page.evaluate(async () => {
			try {
				// A host the CSP allows (Sentry), so the request reaches the network fixture
				await fetch("https://o1.ingest.de.sentry.io/track");
				return false;
			} catch {
				return true;
			}
		});
		expect(failed).toBe(true);
		expect(violations).toEqual([
			"outside host: GET https://o1.ingest.de.sentry.io/track",
		]);
		violations.length = 0;
	});
	test("records a beacon to an unmocked backend path", async ({
		page,
		violations,
	}) => {
		await page.goto("/");
		await page.evaluate(() => navigator.sendBeacon("/api/not-mocked", "{}"));
		await expect
			.poll(() => violations)
			.toEqual(["unmocked backend path: POST /api/not-mocked"]);
		violations.length = 0;
	});

	test("records a same-origin fetch outside the backend prefixes", async ({
		page,
		violations,
	}) => {
		await page.goto("/");
		await page.evaluate(async () => {
			await fetch("/feed.json");
		});
		expect(violations).toEqual([
			"same-origin fetch outside the backend: GET /feed.json",
		]);
		violations.length = 0;
	});

	test("records a WebSocket", async ({ page, violations }) => {
		await page.goto("/");
		await page.evaluate(
			() =>
				new Promise<void>((resolve) => {
					const ws = new WebSocket("ws://localhost:4174/socket");
					ws.onclose = () => resolve();
					ws.onerror = () => resolve();
				}),
		);
		expect(violations).toEqual(["websocket: ws://localhost:4174/socket"]);
		violations.length = 0;
	});

	test("blocks the Adtelligent and Bidmatic ad partners on purpose, without a violation", async ({
		page,
		api,
		violations,
	}) => {
		await page.goto("/");
		await page.evaluate(async () => {
			await fetch("https://ghb.adtelligent.com/v2/auction/").catch(() => null);
			await fetch("https://adapter.bidmatic.io/bdm/auction").catch(() => null);
		});
		expect(api.blockedPartners).toContain("ghb.adtelligent.com");
		expect(api.blockedPartners).toContain("adapter.bidmatic.io");
		expect(violations).toEqual([]);
	});
	test("treats /apix as a backend path, as Vite's proxy does", async ({
		page,
		violations,
	}) => {
		await page.goto("/");
		await page.evaluate(async () => {
			await fetch("/apix");
		});
		expect(violations).toEqual(["unmocked backend path: GET /apix"]);
		violations.length = 0;
	});

	test("records a mock handler that throws and answers 500", async ({
		page,
		api,
		violations,
	}) => {
		api.set("GET /api/boom", () => {
			throw new Error("bad mock");
		});
		await page.goto("/");
		const status = await page.evaluate(
			async () => (await fetch("/api/boom")).status,
		);
		expect(status).toBe(500);
		expect(violations).toEqual(["mock handler threw: GET /api/boom: bad mock"]);
		violations.length = 0;
	});

	test("refuses to hold the same answer twice", ({ api }) => {
		api.hold("GET /api/feed");
		expect(() => api.hold("GET /api/feed")).toThrow("Already held");
	});

	test("ends cleanly when a held answer is never released", async ({
		page,
		api,
	}) => {
		api.hold("GET /api/feed");
		await page.goto("/");
		await expect(
			page.getByRole("main").getByText("Loading news...", { exact: true }),
		).toBeAttached();
	});
});

test.describe("CSP in the e2e run (vite preview serves vercel.json)", () => {
	test("pages load without a single CSP violation", async ({
		page,
		violations,
	}) => {
		await page.goto("/");
		await expect(page.getByRole("main")).toBeVisible();
		await page.goto("/login");
		await expect(page.getByRole("main")).toBeVisible();
		expect(violations).toEqual([]);
	});

	test("an injected inline script and a foreign script are blocked and recorded", async ({
		page,
		violations,
	}) => {
		await page.goto("/");
		const ran = await page.evaluate(async () => {
			const w = window as unknown as { injected?: boolean };
			const inline = document.createElement("script");
			inline.textContent = "window.injected = true";
			document.head.append(inline);
			const foreign = document.createElement("script");
			foreign.src = "https://example.com/x.js";
			const done = new Promise((resolve) => {
				foreign.onerror = resolve;
				foreign.onload = resolve;
			});
			document.head.append(foreign);
			await done;
			return w.injected === true;
		});
		expect(ran).toBe(false);
		await expect
			.poll(() => violations.filter((v) => v.startsWith("CSP")).length)
			.toBe(2);
		expect(violations.every((v) => v.startsWith("CSP"))).toBe(true);
		violations.length = 0;
	});
});
