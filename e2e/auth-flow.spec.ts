import type { Page } from "@playwright/test";
import { OFFLINE_TEXT } from "../src/components/wakeUpText";
import { expect, test } from "./fixtures";
import { USER } from "./mockData";

const HTTP_UNAUTHORIZED = 401;
const HTTP_CONFLICT = 409;
const NEW_PASSWORD = "e2e-password-1";

test.describe("auth flow", () => {
	test("home page shows the brand and the guest sign-in links", async ({
		page,
	}) => {
		await page.goto("/");
		const banner = page.getByRole("banner");
		await expect(
			banner.getByRole("link", { name: "AdTell", exact: true }),
		).toBeVisible();
		await expect(
			banner.getByRole("link", { name: "Sign in", exact: true }),
		).toBeVisible();
		await expect(
			banner.getByRole("link", { name: "Sign up", exact: true }),
		).toBeVisible();
	});

	test("navigates to the sign-in page", async ({ page }) => {
		await page.goto("/");
		await page
			.getByRole("banner")
			.getByRole("link", { name: "Sign in", exact: true })
			.click();
		await expect(page).toHaveURL("/login");
		const main = page.getByRole("main");
		await expect(
			main.getByRole("heading", { name: "Sign in", exact: true }),
		).toBeVisible();
		await expect(main.getByLabel("Email", { exact: true })).toBeVisible();
		await expect(main.getByLabel("Password", { exact: true })).toBeVisible();
		// A plain visit starts empty: nothing filled in, no field focused for the visitor
		await expect(main.getByLabel("Email", { exact: true })).toHaveValue("");
		// Focusing runs in a timeout: let one pass, so «not focused» is not just «too early»
		await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
		await expect(
			main.getByLabel("Password", { exact: true }),
		).not.toBeFocused();
	});

	test("register page has email, password and confirmation", async ({
		page,
	}) => {
		await page.goto("/register");
		const main = page.getByRole("main");
		await expect(
			main.getByRole("heading", { name: "Sign up", exact: true }),
		).toBeVisible();
		await expect(main.getByLabel("Email", { exact: true })).toBeVisible();
		await expect(main.getByLabel("Password", { exact: true })).toBeVisible();
		await expect(
			main.getByLabel("Confirm password", { exact: true }),
		).toBeVisible();
	});

	test("sign-in form shows validation errors on an empty submit", async ({
		page,
		api,
	}) => {
		await page.goto("/login");
		await page
			.getByRole("main")
			.getByRole("button", { name: "Sign in", exact: true })
			.click();
		await expect(
			page.getByRole("main").getByText("Enter a valid email", { exact: true }),
		).toBeVisible();
		expect(api.count("POST /api/auth/login")).toBe(0);
	});

	test("register form shows validation errors on an empty submit", async ({
		page,
		api,
	}) => {
		await page.goto("/register");
		await page
			.getByRole("main")
			.getByRole("button", { name: "Create account", exact: true })
			.click();
		await expect(
			page.getByRole("main").getByText("Enter a valid email", { exact: true }),
		).toBeVisible();
		expect(api.count("POST /api/auth/register")).toBe(0);
	});

	test("theme buttons switch the page to dark and back", async ({ page }) => {
		await page.goto("/");
		const banner = page.getByRole("banner");
		const html = page.locator("html");

		await banner
			.getByRole("button", { name: "Dark theme", exact: true })
			.click();
		await expect(html).toHaveClass(/(^|\s)dark(\s|$)/);
		await banner
			.getByRole("button", { name: "Light theme", exact: true })
			.click();
		await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/);
	});

	test("a wrong password shows the error and keeps the user on the form", async ({
		page,
		api,
	}) => {
		api.set("POST /api/auth/login", {
			status: HTTP_UNAUTHORIZED,
			body: { error: "<b>server text</b>" },
		});
		await page.goto("/login");
		const main = page.getByRole("main");
		await main.getByLabel("Email", { exact: true }).fill(USER.email);
		await main.getByLabel("Password", { exact: true }).fill("wrong-password");
		await main.getByRole("button", { name: "Sign in", exact: true }).click();

		await expect(main.getByRole("alert")).toHaveText(
			"Wrong email or password.",
		);
		await expect(page).toHaveURL("/login");
		await expect(page.getByText("server text")).toHaveCount(0);
	});

	const ROOM_UNDER_MESSAGE_PX = 12;
	const REFUSED = [
		{
			path: "/login",
			submit: "Sign in",
			last: "Password",
			request: "POST /api/auth/login",
			status: 401,
		},
		{
			path: "/register",
			submit: "Create account",
			last: "Confirm password",
			request: "POST /api/auth/register",
			status: 409,
		},
	];
	for (const form of REFUSED)
		test(`${form.path} on a phone: a refusal is on the screen, and the focus is in the field above it`, async ({
			page,
			api,
		}) => {
			api.set(form.request, {
				status: form.status,
				body: { error: "server text" },
			});
			await page.setViewportSize({ width: 375, height: 667 });
			await page.goto(form.path);
			const main = page.getByRole("main");
			const fields = main.getByRole("textbox");
			await fields.first().fill("reader@example.com");
			for (const input of await main.locator("input[type=password]").all())
				await input.fill("wrong-password");
			const last = main.getByLabel(form.last, { exact: true });
			await main
				.getByRole("button", { name: form.submit, exact: true })
				.click();

			await expect(main.getByRole("alert")).toBeInViewport({ ratio: 1 });
			await expect(last).toBeFocused();
			// Enter in a field sends the form too
			await page.keyboard.press("Enter");
			await expect.poll(() => api.count(form.request)).toBe(2);
			await expect(last).toBeFocused();
			await expect(main.getByRole("alert")).toBeInViewport({ ratio: 1 });
		});

	for (const form of REFUSED)
		for (const { width, height, moves } of [
			{ width: 375, height: 667, moves: true },
			{ width: 1440, height: 900, moves: false },
		])
			test(`${form.path} at ${width}×${height}: a refusal of a form sent with Enter is on the screen, and the page ${moves ? "goes to it" : "stays"}`, async ({
				page,
				api,
			}) => {
				api.set(form.request, {
					status: form.status,
					body: { error: "server text" },
				});
				await page.setViewportSize({ width, height });
				await page.goto(form.path);
				const main = page.getByRole("main");
				await main.getByRole("textbox").first().fill("reader@example.com");
				for (const input of await main.locator("input[type=password]").all())
					await input.fill("wrong-password");
				const last = main.getByLabel(form.last, { exact: true });
				await expect(last).toBeFocused();
				const before = await page.evaluate(() => window.scrollY);
				await page.keyboard.press("Enter");

				await expect(main.getByRole("alert")).toBeInViewport({ ratio: 1 });
				await expect(last).toBeFocused();
				const after = await page.evaluate(() => window.scrollY);
				if (moves) expect(after).toBeGreaterThan(before);
				else expect(after).toBe(before);
				// Its red frame does not touch the edge of the screen
				const message = await main.getByRole("alert").boundingBox();
				expect(
					height - (message?.y ?? height) - (message?.height ?? 0),
				).toBeGreaterThanOrEqual(ROOM_UNDER_MESSAGE_PX);
			});

	test("on sign-up a demo account that fails says so under the header, not behind it", async ({
		page,
		api,
	}) => {
		api.set("POST /api/auth/demo", { status: 404, body: { error: "x" } });
		// The same small phone with the bars of Safari on the screen
		await page.setViewportSize({ width: 375, height: 553 });
		await page.goto("/register");
		const main = page.getByRole("main");
		const demo = main.getByRole("button", { name: "Try the demo account" });
		const header = await page.getByRole("banner").boundingBox();
		const button = await demo.boundingBox();
		if (!header || !button) throw new Error("no box");
		// The button right under the header: the message comes above it, out of view
		await page.evaluate((y) => window.scrollTo(0, y), button.y - header.height);
		await demo.click();

		const alert = main.getByRole("alert");
		await expect(alert).toBeVisible();
		const message = await alert.boundingBox();
		expect(message?.y).toBeGreaterThanOrEqual(header.height);
	});

	test("the demo account signs in and opens the advertiser tools", async ({
		page,
		api,
	}) => {
		await page.goto("/login");
		// After the demo sign-in the app confirms the session with /auth/me
		api.set("GET /api/auth/me", { status: 200, body: { ...USER } });
		await page
			.getByRole("main")
			.getByRole("button", { name: "Try the demo account", exact: true })
			.click();

		await expect(page).toHaveURL("/");
		const banner = page.getByRole("banner");
		await expect(
			banner.getByRole("button", { name: "Sign out", exact: true }),
		).toBeVisible();
		await banner.getByRole("link", { name: "Create ad", exact: true }).click();
		await expect(page).toHaveURL("/ads/create");
		expect(api.count("POST /api/auth/demo")).toBe(1);
	});

	test("a guest reads a story from the feed without signing in", async ({
		page,
		api,
	}) => {
		api.set("GET /api/article/e2e-1", {
			status: 200,
			body: { url: "https://news.example/1", html: "<p>Article body</p>" },
		});
		await page.goto("/");
		await page
			.getByRole("main")
			.getByRole("link", {
				name: "Read more: First story about browsers",
				exact: true,
			})
			.click();

		await expect(page).toHaveURL("/news/e2e-1");
		const main = page.getByRole("main");
		await expect(main.getByText("Article body", { exact: true })).toBeVisible();
		await expect(
			main.getByRole("link", { name: "Open original" }),
		).toHaveAttribute("href", "https://news.example/1");
		// Read by its feed id: no link from the page goes to the server
		expect(api.calls.filter((c) => c.includes("/api/article"))).toEqual([
			"GET /api/article/e2e-1",
		]);
		expect(api.count("GET /api/auth/me")).toBe(0);
	});

	test("a story that left the feed says so and leads back to the feed", async ({
		page,
		api,
	}) => {
		api.set("GET /api/article/gone-1", {
			status: 404,
			body: { error: "Not a feed article", statusCode: 404 },
		});
		await page.goto("/news/gone-1");

		const main = page.getByRole("main");
		await expect(
			main.getByText("This story is no longer in the feed.", { exact: true }),
		).toBeVisible();
		await expect(main.getByRole("link", { name: "Open original" })).toHaveCount(
			0,
		);
		await main.getByRole("link", { name: "Back to feed" }).click();
		await expect(page).toHaveURL("/");
	});

	test("a story that failed to load opens after «Try again», with focus on its title", async ({
		page,
		api,
	}) => {
		api.set("GET /api/article/busy-1", {
			status: 503,
			body: { error: "Busy", statusCode: 503 },
		});
		await page.goto("/news/busy-1");

		const main = page.getByRole("main");
		const retry = main.getByRole("button", { name: "Try again", exact: true });
		await expect(retry).toBeVisible();
		api.set("GET /api/article/busy-1", {
			status: 200,
			body: {
				url: "https://news.example/busy",
				title: "Back after a wait",
				html: "<p>Article body</p>",
			},
		});
		await retry.focus();
		await page.keyboard.press("Enter");

		await expect(main.getByText("Article body", { exact: true })).toBeVisible();
		await expect(main.getByRole("heading", { level: 1 })).toBeFocused();
		expect(api.count("GET /api/article/busy-1")).toBe(2);
	});

	test("a story shows its title once, and body headings follow it in order", async ({
		page,
		api,
	}) => {
		api.set("GET /api/article/heads-1", {
			status: 200,
			body: {
				url: "https://news.example/heads",
				title: "Same story title | News Example",
				html: "<h1>Same story title</h1><h3>Part A</h3><p>Article body</p>",
			},
		});
		await page.goto("/news/heads-1");

		const main = page.getByRole("main");
		await expect(main.getByText("Article body", { exact: true })).toBeVisible();
		await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
		await expect(main.getByRole("heading", { level: 1 })).toHaveText(
			"Same story title | News Example",
		);
		// The story's own headings: the page adds «Next stories» after them
		await expect(
			main.locator(".prose").getByRole("heading", { level: 2 }),
		).toHaveText("Part A");
	});

	test("a story opened offline says so, sends nothing, and loads once back online", async ({
		page,
		context,
		api,
	}) => {
		api.set("GET /api/article/e2e-1", {
			status: 200,
			body: { url: "https://news.example/1", html: "<p>Article body</p>" },
		});
		api.set("GET /api/article/e2e-3", {
			status: 200,
			body: { url: "https://news.example/3", html: "<p>Offline body</p>" },
		});
		const main = page.getByRole("main");
		const readMore = (title: string) =>
			main.getByRole("link", { name: `Read more: ${title}`, exact: true });

		// Story A online first: the story page's code is loaded, as for a reader who has used it
		await page.goto("/");
		await readMore("First story about browsers").click();
		await expect(main.getByText("Article body", { exact: true })).toBeVisible();
		await page.goBack();
		await expect(readMore("A story with no date and no content")).toBeVisible();

		await context.setOffline(true);
		await readMore("A story with no date and no content").click();
		await expect(page).toHaveURL("/news/e2e-3");
		await expect(main.getByText(OFFLINE_TEXT, { exact: true })).toBeVisible();
		expect(api.count("GET /api/article/e2e-3")).toBe(0);

		await context.setOffline(false);
		await expect(main.getByText("Offline body", { exact: true })).toBeVisible();
		await expect(main.getByText(OFFLINE_TEXT, { exact: true })).toHaveCount(0);
		expect(api.count("GET /api/article/e2e-3")).toBe(1);
	});

	test("a guest tries the demo from the header and stays on the same page", async ({
		page,
		api,
	}) => {
		await page.goto("/advertise");
		api.set("GET /api/auth/me", { status: 200, body: { ...USER } });
		const banner = page.getByRole("banner");
		// With the keyboard: the button goes away once signed in, and focus must not fall to <body>
		await banner
			.getByRole("button", { name: "Try the demo account", exact: true })
			.focus();
		await page.keyboard.press("Enter");

		const signOut = banner.getByRole("button", {
			name: "Sign out",
			exact: true,
		});
		await expect(signOut).toBeVisible();
		await expect(signOut).toBeFocused();
		await expect(page).toHaveURL("/advertise");
		await expect(
			banner.getByRole("button", { name: "Try the demo account" }),
		).toHaveCount(0);
		expect(api.count("POST /api/auth/demo")).toBe(1);
	});

	const demoNotice = (page: Page) => page.getByTestId("demo-notice");
	const DEMO_NOTICE = "You are signed in with the demo account.";

	test("one click takes a guest to the running auction; the demo sign-in there says so once", async ({
		page,
		api,
	}) => {
		await page.goto("/advertise");
		await page
			.getByRole("main")
			.getByRole("link", { name: "See a live auction" })
			.click();
		await expect(page).toHaveURL("/ads/demo");
		await expect(
			page.getByRole("main").getByRole("button", { name: "Run again" }),
		).toBeEnabled();
		const banner = page.getByRole("banner");
		await expect(banner.getByText("Advertiser", { exact: true })).toHaveCount(
			0,
		);
		await expect(demoNotice(page)).toBeEmpty();

		api.set("GET /api/auth/me", { status: 200, body: { ...USER } });
		await banner
			.getByRole("button", { name: "Try the demo account", exact: true })
			.click();
		await expect(demoNotice(page)).toHaveText(DEMO_NOTICE);
		await expect(page).toHaveURL("/ads/demo");
		// The advertiser menu takes the place of the public one
		await banner.getByRole("link", { name: "Create ad", exact: true }).click();
		await expect(page).toHaveURL("/ads/create");
		await expect(demoNotice(page)).toBeEmpty();
	});

	for (const width of [320, 1280]) {
		test(`the demo sign-in from the form says so on the page that opens (${width} px)`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize({ width, height: 720 });
			await page.goto("/login?next=/ads/demo");
			api.set("GET /api/auth/me", { status: 200, body: { ...USER } });
			await page
				.getByRole("main")
				.getByRole("button", { name: "Try the demo account", exact: true })
				.click();
			await expect(page).toHaveURL("/ads/demo");
			await expect(demoNotice(page)).toHaveText(DEMO_NOTICE);
			const box = page.locator("div", { has: demoNotice(page) }).last();
			await expect(box).toBeInViewport({ ratio: 1 });

			// The page itself, not its loader: until it is there, the footer is hidden
			await expect(
				page.getByRole("heading", { level: 1, name: "Ad Demo" }),
			).toBeVisible();
			// At the end of the page the footer's last link is above the message, not under it
			await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
			const lastLink = await page
				.getByRole("contentinfo")
				.getByRole("link", { name: "Source code", exact: true })
				.boundingBox();
			const message = await box.boundingBox();
			expect((lastLink?.y ?? 0) + (lastLink?.height ?? 0)).toBeLessThan(
				message?.y ?? 0,
			);

			await page.getByRole("button", { name: "Close message" }).click();
			await expect(demoNotice(page)).toBeEmpty();
			await expect(page.getByRole("main")).toBeFocused();
		});
	}

	for (const size of [
		{ width: 320, height: 640 },
		{ width: 375, height: 667 },
	]) {
		test(`the demo message never covers the focused control (${size.width} px)`, async ({
			page,
			api,
		}) => {
			await page.setViewportSize(size);
			await page.goto("/login?next=/ads/demo");
			api.set("GET /api/auth/me", { status: 200, body: { ...USER } });
			await page
				.getByRole("main")
				.getByRole("button", { name: "Try the demo account", exact: true })
				.click();
			await expect(demoNotice(page)).toHaveText(DEMO_NOTICE);
			await expect(
				page.getByRole("main").getByRole("button", { name: "Run again" }),
			).toBeEnabled();

			const covered: string[] = [];
			let last = "";
			// More presses than the page has controls: the message's own button ends the loop
			for (let i = 0; i < 40 && last !== "Close message"; i++) {
				await page.keyboard.press("Tab");
				const focused = await page.evaluate(() => {
					const el = document.activeElement;
					const box = document.querySelector("[data-demo-notice]");
					if (!el || !box) return { name: "", under: false };
					const a = el.getBoundingClientRect();
					const b = box.getBoundingClientRect();
					return {
						name: el.getAttribute("aria-label") ?? el.textContent ?? "",
						under: !box.contains(el) && a.bottom > b.top && a.top < b.bottom,
					};
				});
				last = focused.name;
				if (focused.under) covered.push(focused.name);
			}
			expect(last).toBe("Close message");
			expect(covered).toEqual([]);
		});
	}

	test("a demo that is not available says so under the header", async ({
		page,
		api,
	}) => {
		api.set("POST /api/auth/demo", {
			status: 404,
			body: { error: "Not Found" },
		});
		await page.goto("/");
		const banner = page.getByRole("banner");
		await banner
			.getByRole("button", { name: "Try the demo account", exact: true })
			.click();

		await expect(banner.getByRole("alert")).toHaveText(
			/The demo account is not available right now\./,
		);
		await expect(
			banner.getByRole("button", { name: "Try the demo account", exact: true }),
		).toBeEnabled();
	});

	test("on a phone, «Try again» that signs in leaves focus on the menu button, not <body>", async ({
		page,
		api,
	}) => {
		// The bar with Sign out is hidden at this width
		await page.setViewportSize({ width: 390, height: 844 });
		api.set("POST /api/auth/demo", {
			status: 404,
			body: { error: "Not Found" },
		});
		await page.goto("/advertise");
		const banner = page.getByRole("banner");
		const menuButton = banner.getByRole("button", {
			name: "Menu",
			exact: true,
		});
		await menuButton.click();
		await banner
			.getByRole("button", { name: "Try the demo account", exact: true })
			.click();
		const retry = banner
			.getByRole("alert")
			.getByRole("button", { name: "Try again" });
		await expect(retry).toBeVisible();

		api.set("POST /api/auth/demo", { status: 200, body: { ...USER } });
		api.set("GET /api/auth/me", { status: 200, body: { ...USER } });
		await retry.focus();
		await page.keyboard.press("Enter");

		await expect(banner.getByRole("alert")).toHaveCount(0);
		await expect(menuButton).toBeFocused();
		expect(api.count("POST /api/auth/demo")).toBe(2);
	});

	test("registering a taken email shows the error, not the server's text, and Sign in keeps the email", async ({
		page,
		api,
	}) => {
		api.set("POST /api/auth/register", {
			status: HTTP_CONFLICT,
			body: { error: "<b>duplicate key</b>" },
		});
		await page.goto("/register");
		const main = page.getByRole("main");
		// Spaces around it, as when pasted: Sign in gets the trimmed email
		await main.getByLabel("Email", { exact: true }).fill(`  ${USER.email} `);
		await main.getByLabel("Password", { exact: true }).fill(NEW_PASSWORD);
		await main
			.getByLabel("Confirm password", { exact: true })
			.fill(NEW_PASSWORD);
		await main
			.getByRole("button", { name: "Create account", exact: true })
			.click();

		const alert = main.getByRole("alert");
		await expect(alert).toHaveText("This email is already registered. Sign in");
		await expect(page).toHaveURL("/register");
		await alert.getByRole("link", { name: "Sign in", exact: true }).click();
		// No query at all: the email travels in router state, never in the address
		await expect(page).toHaveURL("/login");
		await expect(main.getByLabel("Email", { exact: true })).toHaveValue(
			USER.email,
		);
		await expect(main.getByLabel("Password", { exact: true })).toBeFocused();
		await expect(page.getByText("duplicate key")).toHaveCount(0);
	});

	test("signing out ends the session and shows the guest links again", async ({
		page,
		api,
	}) => {
		await page.goto("/login");
		api.set("GET /api/auth/me", { status: 200, body: { ...USER } });
		await page
			.getByRole("main")
			.getByRole("button", { name: "Try the demo account", exact: true })
			.click();
		const banner = page.getByRole("banner");
		await banner.getByRole("button", { name: "Sign out", exact: true }).click();

		await expect(
			banner.getByRole("link", { name: "Sign in", exact: true }),
		).toBeVisible();
		await expect.poll(() => api.count("POST /api/auth/logout")).toBe(1);
		// As a real server would after logout; the app must not even ask while the hint is gone
		api.set("GET /api/auth/me", {
			status: 401,
			body: { error: "Unauthorized" },
		});
		// The tools are behind sign-in again
		await page.goto("/ads/mine");
		await expect(page).toHaveURL("/login");
	});

	test("signing out on a signed-in-only page lands on the news, not on sign-in", async ({
		page,
		api,
	}) => {
		await page.goto("/login?next=/ads/mine");
		api.set("GET /api/auth/me", { status: 200, body: { ...USER } });
		await page
			.getByRole("main")
			.getByRole("button", { name: "Try the demo account", exact: true })
			.click();
		await expect(page).toHaveURL("/ads/mine");

		const banner = page.getByRole("banner");
		await banner.getByRole("button", { name: "Sign out", exact: true }).click();

		await expect(
			banner.getByRole("link", { name: "Sign in", exact: true }),
		).toBeVisible();
		await expect(page).toHaveURL("/");
	});

	test("a sign-out the server refuses keeps the reader signed in and says so", async ({
		page,
		api,
	}) => {
		await page.goto("/login");
		api.set("GET /api/auth/me", { status: 200, body: { ...USER } });
		await page
			.getByRole("main")
			.getByRole("button", { name: "Try the demo account", exact: true })
			.click();
		api.set("POST /api/auth/logout", {
			status: 500,
			body: { error: "Internal Server Error" },
		});
		const banner = page.getByRole("banner");
		await banner.getByRole("button", { name: "Sign out", exact: true }).click();

		const alert = banner.getByRole("alert");
		await expect(alert).toHaveText(/Couldn't sign you out\. Try again\./);
		await expect(
			banner.getByRole("button", { name: "Sign out", exact: true }),
		).toBeVisible();
		await expect(page.getByText("Internal Server Error")).toHaveCount(0);

		// The server answers now: «Try again» finishes the sign-out
		api.set("POST /api/auth/logout", { status: 204 });
		await alert.getByRole("button", { name: "Try again", exact: true }).click();
		await expect(
			banner.getByRole("link", { name: "Sign in", exact: true }),
		).toBeVisible();
		await expect(alert).toHaveCount(0);
		await expect.poll(() => api.count("POST /api/auth/logout")).toBe(2);
	});

	test("the header switches from Sign up to Sign in and keeps the page to open", async ({
		page,
	}) => {
		await page.goto("/register?next=%2Fstats");
		const banner = page.getByRole("banner");
		await expect(
			banner.getByRole("link", { name: "Sign up", exact: true }),
		).toHaveAttribute("aria-current", "page");
		await banner.getByRole("link", { name: "Sign in", exact: true }).click();

		await expect(page).toHaveURL(/\/login\?next=%2Fstats$/);
		const main = page.getByRole("main");
		await expect(
			main.getByText("Sign in to continue to the page you opened.", {
				exact: true,
			}),
		).toBeVisible();
	});

	test("Show password reveals the text and keeps the caret", async ({
		page,
	}) => {
		await page.goto("/login");
		const main = page.getByRole("main");
		const field = main.getByLabel("Password", { exact: true });
		await field.fill("secret-123");
		await field.evaluate((el: HTMLInputElement) => el.setSelectionRange(3, 3));

		const toggle = main.getByRole("button", { name: "Show password" });
		await toggle.click();

		await expect(field).toHaveAttribute("type", "text");
		await expect(toggle).toHaveAttribute("aria-pressed", "true");
		await expect(field).toBeFocused();
		expect(
			await field.evaluate((el: HTMLInputElement) => [
				el.selectionStart,
				el.selectionEnd,
			]),
		).toEqual([3, 3]);

		// The toggle never takes Enter: Enter in the field submits the form
		await field.press("Enter");
		await expect(main.getByText("Enter a valid email")).toBeVisible();
		await expect(field).toHaveAttribute("type", "password");
	});
});
