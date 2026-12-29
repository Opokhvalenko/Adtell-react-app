import type { Page } from "@playwright/test";
import { type ApiMock, expect, test } from "./fixtures";

const HTTP_OK = 200;
const ARTICLE_ID = "e2e-table";
const PHONES = [
	{ width: 320, height: 640 },
	{ width: 375, height: 640 },
] as const;
const PHONE = PHONES[1];
const LAPTOP = { width: 1440, height: 900 };

/** Narrower than this a picture says nothing. */
const MIN_PICTURE = 100;
const HASH = "0b9b6cd05c500d56c5bb2ac4078c6bf89f18f7174b26f31b";
const WIDE = `<table><caption>File hashes</caption><tbody><tr><th>Version</th><th>Hash</th></tr><tr><td>20.3155.1</td><td>${HASH}</td></tr></tbody></table>`;
const LONG_CODE =
	"const answer = await client.callTool('search', { query: 'news' });";
const DOCS = '<p><a href="https://news.example/docs">Docs</a></p>';

async function openStory(page: Page, api: ApiMock, html: string) {
	api.set(`GET /api/article/${ARTICLE_ID}`, {
		status: HTTP_OK,
		body: {
			url: "https://news.example/table",
			html: `<p>Start</p>${html}${DOCS}`,
		},
	});
	await page.goto(`/news/${ARTICLE_ID}`);
	await expect(page.locator(".prose table").first()).toBeVisible();
}

const pageOverflow = (page: Page) =>
	page.evaluate(() => {
		const root = document.documentElement;
		return root.scrollWidth - root.clientWidth;
	});
/** Everything in the story the keyboard stops at, apart from links. */
const tabStops = (page: Page) => page.locator(".prose [tabindex='0']");

for (const viewport of PHONES) {
	test(`a wide table scrolls in its frame and the ${viewport.width} px page stays put`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize(viewport);
		await openStory(page, api, WIDE);
		const frame = page.getByRole("group", { name: "File hashes" });
		await expect(frame).toHaveCount(1);
		expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

		await page.getByRole("link", { name: "Docs" }).focus();
		await page.keyboard.press("Shift+Tab");
		await expect(frame).toBeFocused();
		// The focus is visible: the ring is drawn as a shadow
		await expect(frame).not.toHaveCSS("box-shadow", "none");
		await page.keyboard.press("ArrowRight");
		await expect
			.poll(() => frame.evaluate((el) => el.scrollLeft))
			.toBeGreaterThan(0);
	});
}

test("a wide table loses its Tab stop on a screen where it fits", async ({
	page,
	api,
}) => {
	await page.setViewportSize(PHONE);
	await openStory(page, api, WIDE);
	await expect(tabStops(page)).toHaveCount(1);
	await page.setViewportSize(LAPTOP);
	await expect(tabStops(page)).toHaveCount(0);
});

for (const [what, inner] of [
	["a table", WIDE],
	["a code block", `<pre><code>${LONG_CODE}</code></pre>`],
] as const) {
	test(`${what} in a cell: one Tab stop, the outer frame, and no sideways page`, async ({
		page,
		api,
	}) => {
		await page.setViewportSize(PHONE);
		await openStory(
			page,
			api,
			`<table><tr><td>Outer</td><td>${inner}</td></tr></table>`,
		);
		await expect(tabStops(page)).toHaveCount(1);
		await expect(tabStops(page)).toHaveAccessibleName("Table");
		expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
	});
}

const CELLS = "<tr><td>a</td><td>b</td><td>c</td></tr>";
for (const [what, table, tag] of [
	[
		"<th> without <thead>",
		`<table>${CELLS.replaceAll("td", "th")}${CELLS}</table>`,
		"th",
	],
	[
		"<td> in <thead>",
		`<table><thead>${CELLS}</thead><tbody>${CELLS}</tbody></table>`,
		"thead td",
	],
] as const) {
	test(`${what} is spaced like the cells under it`, async ({ page, api }) => {
		await openStory(page, api, table);
		const paddings = (selector: string) =>
			page.locator(`.prose ${selector}`).evaluateAll((cells) =>
				cells.map((el) => {
					const { paddingTop, paddingRight, paddingBottom, paddingLeft } =
						getComputedStyle(el);
					return [paddingTop, paddingRight, paddingBottom, paddingLeft].map(
						(value) => Math.round(Number.parseFloat(value)),
					);
				}),
			);
		const cells = await paddings("tr:last-child > td");
		const under = cells.slice(-3);
		expect(under[1]?.every((padding) => padding > 0)).toBe(true);
		expect(await paddings(tag)).toEqual(under);
	});
}

test("a picture next to a long word in a table stays visible", async ({
	page,
	api,
}) => {
	await page.route("https://cdn.example/chart.svg", (route) =>
		route.fulfill({
			contentType: "image/svg+xml",
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300"/></svg>',
		}),
	);
	await page.setViewportSize(PHONE);
	await openStory(
		page,
		api,
		`<table><tr><td>${HASH}</td><td><img src="https://cdn.example/chart.svg" alt="Chart"></td></tr></table>`,
	);
	const picture = page.getByRole("img", { name: "Chart" });
	await picture.scrollIntoViewIfNeeded();
	await expect
		.poll(() => picture.evaluate((el) => el.getBoundingClientRect().width))
		.toBeGreaterThanOrEqual(MIN_PICTURE);
	expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
});

/** The browser draws a gradient with a noise of one step. */
const NOISE = 2;

/** Brightness (0–255) of the page at the given points, read from a screenshot. */
async function brightness(page: Page, points: { x: number; y: number }[]) {
	const shot = await page.screenshot({ fullPage: true });
	return page.evaluate(
		async ({ bytes, points }) => {
			const image = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
			const scale = image.width / document.documentElement.clientWidth;
			const canvas = new OffscreenCanvas(image.width, image.height);
			const context = canvas.getContext("2d");
			context?.drawImage(image, 0, 0);
			return points.map(({ x, y }) => {
				const [r = 0, g = 0, b = 0] =
					context?.getImageData(
						Math.round(x * scale),
						Math.round(y * scale),
						1,
						1,
					).data ?? [];
				return (r + g + b) / 3;
			});
		},
		{ bytes: [...shot], points },
	);
}

test("the side shadow of a tall table is even from top to bottom", async ({
	page,
	api,
}) => {
	const ROWS = 24;
	const EDGE = 3;
	const VISIBLE = 10;
	await page.setViewportSize(PHONE);
	await openStory(
		page,
		api,
		`<table>${`<tr><td>Row</td><td>${HASH}</td></tr>`.repeat(ROWS)}</table>`,
	);
	// Only the frame's background is compared; halfway, both sides have more to scroll
	const box = await page
		.getByRole("group", { name: "Table" })
		.evaluate((el) => {
			el.querySelector("table")?.style.setProperty("opacity", "0");
			el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
			const { left, right, top, bottom } = el.getBoundingClientRect();
			return { left, right, top: top + scrollY, bottom: bottom + scrollY };
		});
	const middle = (box.top + box.bottom) / 2;
	for (const x of [box.left + EDGE, box.right - EDGE]) {
		const [plain = 0, center = 0, top = 0, bottom = 0] = await brightness(
			page,
			[
				{ x: (box.left + box.right) / 2, y: middle },
				{ x, y: middle },
				{ x, y: box.top + EDGE },
				{ x, y: box.bottom - EDGE },
			],
		);
		expect(Math.abs(plain - center)).toBeGreaterThan(VISIBLE);
		expect(Math.abs(top - center)).toBeLessThanOrEqual(NOISE);
		expect(Math.abs(bottom - center)).toBeLessThanOrEqual(NOISE);
	}
});

test.describe("on a dense screen", () => {
	test.use({ deviceScaleFactor: 2 });

	test("a table that fits shows no line of shadow at its corners", async ({
		page,
		api,
	}) => {
		/** Where the frame starts decides how the browser rounds its layers. */
		const SHIFTS = [0, 0.25, 0.5, 0.75];
		const AROUND = [-1, -0.5, 0, 0.5, 1];
		await page.setViewportSize(PHONE);
		await openStory(page, api, `<table>${CELLS}</table>`);
		const table = page.locator(".prose table");
		for (const shift of SHIFTS) {
			const box = await table.evaluate((el, px) => {
				const frame = el.parentElement ?? el;
				el.style.opacity = "0";
				// Not a margin: it would collapse with the paragraph's and move nothing
				frame.style.position = "relative";
				frame.style.top = `${px}px`;
				const { left, right, top, bottom } = frame.getBoundingClientRect();
				return { left, right, top: top + scrollY, bottom: bottom + scrollY };
			}, shift);
			const points = [box.left + 1, box.right - 1].flatMap((x) =>
				[box.top, box.bottom].flatMap((y) =>
					AROUND.map((step) => ({ x, y: y + step })),
				),
			);
			const seen = await brightness(page, points);
			expect(
				Math.max(...seen) - Math.min(...seen),
				`shifted by ${shift} px`,
			).toBeLessThanOrEqual(NOISE);
		}
	});
});

for (const scheme of ["light", "dark"] as const) {
	test.describe(`${scheme} theme`, () => {
		test.use({ colorScheme: scheme });

		test("the frame has the colour of the page, not of a card", async ({
			page,
			api,
		}) => {
			await openStory(page, api, WIDE);
			const [frame, body] = await page
				.locator(".prose table")
				.evaluate((table) => {
					const color = (el: Element | null) =>
						el ? getComputedStyle(el).backgroundColor : "";
					return [color(table.parentElement), color(document.body)];
				});
			expect(body).not.toBe("");
			expect(frame).toBe(body);
		});
	});
}
