import type { Page } from "@playwright/test";
import { type ApiMock, expect, test } from "./fixtures";
import { STORY_IMAGE_ORIGIN } from "./mockData";

const HTTP_OK = 200;
const ARTICLE_ID = "e2e-pictures";
const PHONE = { width: 375, height: 800 };
const FULL_SIZE = /open the picture at full size/;
const MARK_PX = 28;

const PICTURES = {
	big: { width: 3000, height: 1500 },
	icon: { width: 24, height: 24 },
	linked: { width: 2000, height: 1000 },
	cell: { width: 900, height: 900 },
} as const;
type Name = keyof typeof PICTURES;
const urlOf = (name: Name) => `${STORY_IMAGE_ORIGIN}/${name}.svg`;

/** The reading margin of a picture in the middle of a story (2em). */
const MARGIN = "32px";

const HTML = `<img src="${urlOf("big")}" alt="First chart">
	<p>Text after the picture.</p>
	<p>An icon <img src="${urlOf("icon")}" alt="Icon"> in a line.</p>
	<p><a href="https://news.example/full"><img src="${urlOf("linked")}" alt="Linked chart"></a></p>
	<table><tr><td>Cell</td><td><img src="${urlOf("cell")}" alt="Cell chart"></td></tr></table>`;

function serve(api: ApiMock) {
	for (const [name, { width, height }] of Object.entries(PICTURES)) {
		api.set(`GET ${urlOf(name as Name)}`, {
			status: HTTP_OK,
			contentType: "image/svg+xml",
			body: Buffer.from(
				`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#4a7"/></svg>`,
			),
		});
	}
	api.set(`GET /api/article/${ARTICLE_ID}`, {
		status: HTTP_OK,
		body: { url: "https://news.example/p", title: "Pictures", html: HTML },
	});
}

const picture = (page: Page, alt: string) =>
	page.locator(".prose").getByRole("img", { name: alt, exact: true });

/** The distance between two parts of the story: the ad above may still move all of it. */
const offsetOf = (page: Page, selector: string) =>
	page.evaluate((target) => {
		const top = (el: Element | null) => el?.getBoundingClientRect().top ?? 0;
		const prose = document.querySelector(".prose");
		return top(prose?.querySelector(target) ?? null) - top(prose);
	}, selector);

test.beforeEach(async ({ page, api }) => {
	serve(api);
	await page.setViewportSize(PHONE);
	await page.goto(`/news/${ARTICLE_ID}`);
	await expect(page.locator(".prose")).toBeVisible();
});

test("a shrunk picture opens at full size in a new tab; the source learns no page of ours", async ({
	page,
	context,
	violations,
}) => {
	const link = page.getByRole("link", { name: /First chart/ });
	await expect(link).toHaveAccessibleName(FULL_SIZE);
	const asked = context.waitForEvent("request", (request) =>
		request.isNavigationRequest(),
	);
	const opened = context.waitForEvent("page");
	await link.focus();
	await page.keyboard.press("Enter");
	const request = await asked;
	expect(request.url()).toBe(urlOf("big"));
	expect(request.headers().referer).toBeUndefined();
	await (await opened).close();
	await expect(page).toHaveURL(`/news/${ARTICLE_ID}`);
	// The mocks answer pictures only inside a page: the new tab is the one request they refuse
	expect(violations).toEqual([`outside host: GET ${urlOf("big")}`]);
	violations.length = 0;
});

test("icons and pictures the site made a link get no link of ours", async ({
	page,
}) => {
	const cell = page.getByRole("link", { name: /Cell chart/ });
	await cell.scrollIntoViewIfNeeded();
	await expect(cell).toHaveAccessibleName(FULL_SIZE);
	for (const alt of ["Icon", "Linked chart"]) {
		await picture(page, alt).scrollIntoViewIfNeeded();
		await expect
			.poll(() =>
				picture(page, alt).evaluate((el: HTMLImageElement) => el.naturalWidth),
			)
			.toBeGreaterThan(0);
	}
	await expect(page.locator(".prose").getByRole("link")).toHaveCount(3);
	await expect(
		page.getByRole("link", { name: "Linked chart", exact: true }),
	).toHaveAttribute("href", "https://news.example/full");
});

test("the link around a picture keeps the story's margins", async ({
	page,
	api,
}) => {
	const img = `<img src="${urlOf("big")}" alt="">`;
	api.set("GET /api/article/margins", {
		status: HTTP_OK,
		body: {
			url: "https://news.example/m",
			title: "Margins",
			html: `${img}<h2>Heading</h2>${img}<p>Text</p>${img}<hr>${img}<p>Text</p>${img}`,
		},
	});
	await page.goto("/news/margins");
	await expect(page.locator(".prose img")).toHaveCount(5);
	const margins = await page.locator(".prose img").evaluateAll((imgs) =>
		imgs.map((el) => {
			const of = (target: Element | null) => {
				if (!target) return "";
				const { marginTop, marginBottom } = getComputedStyle(target);
				return `${marginTop} ${marginBottom}`;
			};
			return [of(el.parentElement), of(el)];
		}),
	);
	const inside = "0px 0px";
	expect(margins).toEqual([
		// First in the story, under a heading, in the text, under a line, last
		[`0px ${MARGIN}`, inside],
		[`0px ${MARGIN}`, inside],
		[`${MARGIN} ${MARGIN}`, inside],
		[`0px ${MARGIN}`, inside],
		[`${MARGIN} 0px`, inside],
	]);
});

test("the mark is in the picture's corner and moves nothing", async ({
	page,
}) => {
	const link = page.getByRole("link", { name: /First chart/ });
	const mark = link.locator("[aria-hidden]").first();
	await expect(mark).toBeVisible();
	const [img, icon] = [
		await picture(page, "First chart").boundingBox(),
		await mark.boundingBox(),
	];
	if (!img || !icon) throw new Error("no box");
	expect(icon.width).toBe(MARK_PX);
	expect(img.x + img.width - (icon.x + icon.width)).toBeCloseTo(8, 0);
	expect(img.y + img.height - (icon.y + icon.height)).toBeCloseTo(8, 0);

	const withMark = await offsetOf(page, "p");
	await mark.evaluate((el) => el.remove());
	expect(await offsetOf(page, "p")).toBe(withMark);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - innerWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
