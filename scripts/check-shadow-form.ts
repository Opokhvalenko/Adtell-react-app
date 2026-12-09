/**
 * Signs in and checks the Create ad form and Ad Demo of a running app.
 * Manual check, not part of the test suite (Node 22.12+):
 *   BASE_URL=https://<frontend> E2E_EMAIL=… E2E_PASSWORD=… node --experimental-strip-types scripts/check-shadow-form.ts
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { e2eCredentials } from "./credentials.ts";
import { requiredUrl } from "./env.ts";

const USAGE =
	"Usage: BASE_URL=https://<frontend> E2E_EMAIL=… E2E_PASSWORD=… node --experimental-strip-types scripts/check-shadow-form.ts";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, "../screenshots");
const FE = requiredUrl("BASE_URL", USAGE);

async function run() {
	const browser = await chromium.launch();
	const context = await browser.newContext({
		viewport: { width: 1440, height: 900 },
	});
	const page = await context.newPage();

	// Login first
	await page.goto(`${FE}/login`, {
		waitUntil: "domcontentloaded",
		timeout: 30000,
	});
	await page.waitForTimeout(2000);
	const { email, password } = e2eCredentials();
	await page.fill('input[autocomplete="email"]', email);
	await page.fill('input[autocomplete="current-password"]', password);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();

	try {
		await page.waitForURL("**/", { timeout: 10000 });
		console.log("[OK] Logged in");
	} catch {
		console.log("[FAIL] Login failed");
		await page.screenshot({
			path: path.join(OUT, "deployed-login-fail.png"),
			fullPage: true,
		});
		await browser.close();
		return;
	}

	// Navigate to create ad (shadow form)
	await page.goto(`${FE}/ads/create`, {
		waitUntil: "domcontentloaded",
		timeout: 15000,
	});
	await page.waitForTimeout(3000);

	const url = page.url();
	console.log(`URL: ${url}`);

	const bodyText = await page.locator("body").textContent();
	console.log(`Page text (first 300): ${bodyText?.trim().substring(0, 300)}`);

	await page.screenshot({
		path: path.join(OUT, "deployed-create-ad.png"),
		fullPage: true,
	});
	console.log("[OK] Screenshot: deployed-create-ad.png");

	// Also check ad demo
	await page.goto(`${FE}/ads/demo`, {
		waitUntil: "domcontentloaded",
		timeout: 15000,
	});
	await page.waitForTimeout(3000);
	await page.screenshot({
		path: path.join(OUT, "deployed-ad-demo.png"),
		fullPage: true,
	});
	console.log("[OK] Screenshot: deployed-ad-demo.png");

	await browser.close();
	console.log("Done.");
}

run();
