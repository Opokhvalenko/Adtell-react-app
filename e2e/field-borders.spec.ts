import type { Locator } from "@playwright/test";
import { statsAnswer } from "../src/test/statsAnswer";
import { expect, signIn, test } from "./fixtures";

const HTTP_OK = 200;
/** `--app-control-border` and `--app-border` in each theme: the contrast is checked in `tokens.contrast.test.ts`. */
const THEMES = [
	{
		scheme: "light",
		field: "rgb(127, 133, 146)",
		quiet: "rgb(228, 230, 235)",
	},
	{ scheme: "dark", field: "rgb(101, 109, 126)", quiet: "rgb(35, 40, 54)" },
] as const;
/** Tailwind `red-500`, as Chrome reports it. */
const INVALID = "lab(55.4814 75.0732 48.8528)";

async function expectBorders(fields: Locator[], color: string): Promise<void> {
	for (const field of fields) {
		await expect(field).toHaveCSS("border-top-color", color);
		await expect(field).toHaveCSS("border-top-width", "1px");
	}
}

for (const { scheme, field, quiet } of THEMES) {
	test.describe(`field borders (${scheme} theme)`, () => {
		test.use({ colorScheme: scheme });

		test("sign-in: a visible frame, red when the value is wrong", async ({
			page,
		}) => {
			await page.goto("/login");
			const main = page.getByRole("main");
			const email = main.getByLabel("Email");
			const password = main.getByLabel("Password", { exact: true });
			await expectBorders([email, password], field);

			await main.getByRole("button", { name: "Sign in", exact: true }).click();
			// Both fields are wrong and focus goes to Email, so Password shows the frame without focus
			await expect(password).toHaveAttribute("aria-invalid", "true");
			await expectBorders([password], INVALID);
		});

		test("Stats: every field has it, buttons and the table frame stay quiet", async ({
			page,
			api,
		}) => {
			await signIn(page, api);
			api.set("GET /api/analytics/stats", {
				status: HTTP_OK,
				body: statsAnswer([
					{
						day: "2026-12-13",
						event: "bidWon",
						adapter: "adtell",
						count: 5,
						wins: 5,
						cpmAvg: 1,
					},
				]),
			});
			await page.goto("/stats");
			const main = page.getByRole("main");
			const next = main.getByRole("button", { name: "Next page" });
			await expect(next).toBeVisible();

			const fields = main.locator("input:visible, select:visible");
			// Saved view, its name and the page size
			expect(await fields.count()).toBeGreaterThanOrEqual(3);
			await expectBorders(
				[
					...(await fields.all()),
					main.getByRole("button", { name: /Dates \(UTC\)/ }),
				],
				field,
			);
			const tableFrame = main
				.getByRole("region", { name: "Statistics table" })
				.locator("..");
			await expectBorders([next, tableFrame], quiet);
		});
	});
}
