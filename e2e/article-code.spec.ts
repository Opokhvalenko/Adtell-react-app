import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";

const HTTP_OK = 200;
const ARTICLE_ID = "e2e-code";
const ARTICLE = `GET /api/article/${ARTICLE_ID}`;
const PHONE_WIDTH = 320;
const PHONE_HEIGHT = 640;
const USUAL_PHONE_WIDTH = 375;
const LAPTOP = { width: 1440, height: 900 };
/** What Chrome reports for a pseudo-element that draws nothing. */
const NO_CONTENT = "none";
const TRANSPARENT = "rgba(0, 0, 0, 0)";
/** The class the theme sets on <html> for the dark theme, as a whole word. */
const DARK_CLASS = /(^|\s)dark(\s|$)/;

/** Text of each code sample: the sanitizer drops `id`, so the tests find code by its whole text. */
const CODE = {
	paragraph: "npm ci",
	heading: "vite build",
	link: "linked code",
	long: "a-very-long-unbroken-inline-code-token-that-is-wider-than-a-small-phone",
	block: "const answer = 42;",
} as const;

const HTML = [
	`<p>Run <code>${CODE.paragraph}</code> before the tests.</p>`,
	`<h2>Ship with <code>${CODE.heading}</code></h2>`,
	`<p>See <a href="https://news.example/docs"><code>${CODE.link}</code></a> for more.</p>`,
	`<p>Long: <code>${CODE.long}</code></p>`,
	`<pre><code>${CODE.block}</code></pre>`,
].join("");

const INLINE = [CODE.paragraph, CODE.heading, CODE.link] as const;
/** The typography plugin's weights, kept as they are: bold inline code, plain block code. */
const INLINE_WEIGHT = "600";
const BLOCK_WEIGHT = "400";

type CodeStyle = {
	before: string;
	after: string;
	background: string;
	paddingLeft: number;
	paddingRight: number;
	paddingTop: number;
	borderRadius: string;
	borderWidth: string;
	fontWeight: string;
	blockBackground: string;
	radiusToken: string;
};

function readStyle(code: Locator): Promise<CodeStyle> {
	return code.evaluate((el) => {
		const own = getComputedStyle(el);
		const pre = el.closest(".prose")?.querySelector("pre");
		// A probe resolves the radius token to the same computed form as the chip's own value
		const probe = el.ownerDocument.createElement("span");
		probe.style.borderRadius = "var(--radius-control)";
		el.ownerDocument.body.append(probe);
		const radiusToken = getComputedStyle(probe).borderRadius;
		probe.remove();
		return {
			before: getComputedStyle(el, "::before").content,
			after: getComputedStyle(el, "::after").content,
			background: own.backgroundColor,
			paddingLeft: Number.parseFloat(own.paddingLeft),
			paddingRight: Number.parseFloat(own.paddingRight),
			paddingTop: Number.parseFloat(own.paddingTop),
			borderRadius: own.borderRadius,
			borderWidth: own.borderWidth,
			fontWeight: own.fontWeight,
			// The block's background is --app-surface-2, the chip's colour in either theme
			blockBackground: pre ? getComputedStyle(pre).backgroundColor : "",
			radiusToken,
		};
	});
}

for (const scheme of ["light", "dark"] as const) {
	test.describe(`article code (${scheme} theme)`, () => {
		test.use({ colorScheme: scheme });

		test.beforeEach(async ({ page, api }) => {
			api.set(ARTICLE, {
				status: HTTP_OK,
				body: { url: "https://news.example/code", html: HTML },
			});
			await page.goto(`/news/${ARTICLE_ID}`);
			await expect(code(page.locator(".prose"), CODE.block)).toBeVisible();
			// The page follows the system theme by default: prove this run is in the right one
			const html = page.locator("html");
			if (scheme === "dark") await expect(html).toHaveClass(DARK_CLASS);
			else await expect(html).not.toHaveClass(DARK_CLASS);
		});

		for (const sample of INLINE) {
			test(`inline code «${sample}» draws no backticks and sits on a chip`, async ({
				page,
			}) => {
				const style = await readStyle(code(page.locator(".prose"), sample));
				expect(style.before).toBe(NO_CONTENT);
				expect(style.after).toBe(NO_CONTENT);
				expect(style.blockBackground).not.toBe(TRANSPARENT);
				expect(style.background).toBe(style.blockBackground);
				expect(style.paddingLeft).toBeGreaterThan(0);
				expect(style.paddingRight).toBeGreaterThan(0);
				expect(style.radiusToken).not.toBe("0px");
				expect(style.borderRadius).toBe(style.radiusToken);
				expect(style.fontWeight).toBe(INLINE_WEIGHT);
			});
		}

		test("block code keeps its plain look inside the grey block", async ({
			page,
		}) => {
			const style = await readStyle(code(page.locator(".prose"), CODE.block));
			expect(style).toMatchObject({
				before: NO_CONTENT,
				after: NO_CONTENT,
				background: TRANSPARENT,
				paddingLeft: 0,
				paddingRight: 0,
				paddingTop: 0,
				borderRadius: "0px",
				borderWidth: "0px",
				fontWeight: BLOCK_WEIGHT,
			});
		});
	});
}

test("a long inline code token does not make a 320 px page scroll sideways", async ({
	page,
	api,
}) => {
	await page.setViewportSize({ width: PHONE_WIDTH, height: PHONE_HEIGHT });
	api.set(ARTICLE, {
		status: HTTP_OK,
		body: { url: "https://news.example/code", html: HTML },
	});
	await page.goto(`/news/${ARTICLE_ID}`);
	const long = code(page.locator(".prose"), CODE.long);
	await expect(long).toBeVisible();
	expect((await readStyle(long)).paddingLeft).toBeGreaterThan(0);
	// The token wraps inside the screen; a clipping parent would hide a page overflow
	const box = await long.boundingBox();
	expect(box).not.toBeNull();
	expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(PHONE_WIDTH);
	const overflow = await page.evaluate(() => {
		const root = document.documentElement;
		return root.scrollWidth - root.clientWidth;
	});
	expect(overflow).toBeLessThanOrEqual(0);
});

test.describe("code blocks on a phone", () => {
	const WIDE =
		"const answer = await client.callTool('search', { query: 'news' });";
	const NARROW = "npm ci";

	test.beforeEach(async ({ page, api }) => {
		await page.setViewportSize({
			width: USUAL_PHONE_WIDTH,
			height: PHONE_HEIGHT,
		});
		api.set(ARTICLE, {
			status: HTTP_OK,
			body: {
				url: "https://news.example/code",
				html: `<p>Start</p><pre><code>${NARROW}</code></pre><pre><code>${WIDE}</code></pre><p><a href="https://news.example/docs">Docs</a></p>`,
			},
		});
		await page.goto(`/news/${ARTICLE_ID}`);
	});

	test("Tab reaches only the block that scrolls sideways, and the arrows scroll it", async ({
		page,
	}) => {
		const block = page.getByRole("group", { name: "Code sample" });
		await expect(block).toHaveCount(1);
		await expect(block).toHaveText(WIDE);

		const docs = page.getByRole("link", { name: "Docs" });
		await docs.focus();
		await page.keyboard.press("Shift+Tab");
		await expect(block).toBeFocused();
		// The focus is visible: the ring is drawn as a shadow
		await expect(block).not.toHaveCSS("box-shadow", "none");
		await page.keyboard.press("ArrowRight");
		await expect
			.poll(() => block.evaluate((el) => el.scrollLeft))
			.toBeGreaterThan(0);

		await page.keyboard.press("Shift+Tab");
		// The narrow block before it is no stop
		await expect(page.locator("pre:focus")).toHaveCount(0);
	});

	test("a wider screen, where the code fits, has no extra Tab stop", async ({
		page,
	}) => {
		const block = page.getByRole("group", { name: "Code sample" });
		await expect(block).toHaveCount(1);
		await page.setViewportSize(LAPTOP);
		await expect(block).toHaveCount(0);
		await expect(page.locator("pre[tabindex]")).toHaveCount(0);
	});
});

function code(scope: Locator, text: string): Locator {
	return scope
		.locator("code")
		.filter({ hasText: new RegExp(`^${escapeRegExp(text)}$`) });
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
