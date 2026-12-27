import {
	GOOGLE_AD_MESSAGE,
	GOOGLE_AD_ORIGIN,
	GOOGLE_AD_SRC,
} from "../src/features/ads/googleAd";
import { expect, signIn, test } from "./fixtures";

/** Longer than the slot's empty-bar fallback (`DEFAULT_FALLBACK_MS` in AdSlot). */
const AUCTION_DONE_MS = 10_000;
/** Google's own hosts, by name; the fixture would also count them as outside hosts. */
const GOOGLE_HOST =
	/(^|\.)(google|googlesyndication|doubleclick|googletagservices)\./;
const FRAME = "iframe[title='Google test ad']";

test("Ad Demo asks Google and the ads address nothing until «Load a Google test ad» is clicked", async ({
	page,
	api,
}) => {
	const asked: string[] = [];
	page.on("request", (request) => {
		const url = new URL(request.url());
		if (url.origin === GOOGLE_AD_ORIGIN || GOOGLE_HOST.test(url.hostname))
			asked.push(url.href);
	});
	// A stand-in for the page on the ads address (the real one would load Google): it only
	// reports a state, as the real page does after Google answers
	await page.route(`${GOOGLE_AD_ORIGIN}/**`, (route) =>
		route.fulfill({
			contentType: "text/html",
			body: `<script>parent.postMessage(${JSON.stringify(GOOGLE_AD_MESSAGE.shown)}, "*")</script>`,
		}),
	);
	await signIn(page, api);
	await page.goto("/ads/demo");
	// The page's own auction has run: everything it asks on open has been asked
	await expect(
		page.getByRole("button", { name: "Run again", exact: true }),
	).toBeEnabled({ timeout: AUCTION_DONE_MS });

	expect(asked).toEqual([]);
	await expect(page.locator(FRAME)).toHaveCount(0);

	await page
		.getByRole("button", { name: "Load a Google test ad", exact: true })
		.click();

	await expect(page.locator(FRAME)).toHaveAttribute("src", GOOGLE_AD_SRC);
	await expect(
		page.getByText("Google showed an ad.", { exact: true }),
	).toBeVisible();
	expect(asked).toEqual([GOOGLE_AD_SRC]);
});
