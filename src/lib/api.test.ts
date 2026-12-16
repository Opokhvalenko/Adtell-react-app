import { afterEach, describe, expect, it, vi } from "vitest";
import {
	ApiRequestError,
	articleErrorMessage,
	canRetryArticle,
	fetchArticleById,
	fetchFeed,
} from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("fetchFeed", () => {
	it("dates a story by when it was published, and reads HN stats from its content", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(() =>
				Promise.resolve(
					new Response(
						JSON.stringify({
							items: [
								{
									id: "1",
									title: "T",
									link: "https://a.dev/1",
									createdAt: "2025-10-05T20:04:34Z",
									pubDate: "2025-10-05T18:38:40Z",
									content: "<p>Points: 40</p><p># Comments: 3</p>",
								},
								{
									id: "2",
									title: "U",
									link: "https://b.dev/2",
									createdAt: "2025-10-05T20:00:00Z",
								},
							],
						}),
						{ status: 200, headers: { "content-type": "application/json" } },
					),
				),
			),
		);

		const { items } = await fetchFeed();
		expect(items[0]).toMatchObject({
			date: "2025-10-05T18:38:40Z",
			points: 40,
			comments: 3,
			excerpt: null,
		});
		// No pubDate: falls back to when the server saved it
		expect(items[1].date).toBe("2025-10-05T20:00:00Z");
	});

	const feedWithImages = (images: unknown[]) =>
		vi.stubGlobal(
			"fetch",
			vi.fn(() =>
				Promise.resolve(
					new Response(
						JSON.stringify({
							items: images.map((image, i) => ({
								id: String(i),
								title: `Story ${i}`,
								link: `https://a.dev/${i}`,
								createdAt: "2025-10-05T20:00:00Z",
								image,
							})),
						}),
						{ status: 200, headers: { "content-type": "application/json" } },
					),
				),
			),
		);

	it("keeps an https picture and gives null when there is none", async () => {
		feedWithImages(["https://img.test/a.jpg", null]);
		const { items } = await fetchFeed();
		expect(items.map((item) => item.image)).toEqual([
			"https://img.test/a.jpg",
			null,
		]);
	});

	it("a story without the image field (an older server) has no picture", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(() =>
				Promise.resolve(
					new Response(
						JSON.stringify({
							items: [{ id: "1", title: "T", link: "https://a.dev/1" }],
						}),
						{ status: 200 },
					),
				),
			),
		);
		const { items } = await fetchFeed();
		expect(items[0].image).toBeNull();
	});

	it("refuses an unsafe picture but keeps the story", async () => {
		const unsafe = [
			"http://img.test/a.jpg",
			"/a.png",
			"javascript:alert(1)",
			"data:image/png;base64,AAAA",
			"https://u:p@img.test/a.png",
			42,
			{ url: "https://img.test/a.jpg" },
		];
		feedWithImages(unsafe);
		const { items } = await fetchFeed();
		expect(items).toHaveLength(unsafe.length);
		expect(items.every((item) => item.image === null)).toBe(true);
	});
});

describe("fetchArticleById", () => {
	const answer = (body: string, status = 200) =>
		vi.stubGlobal(
			"fetch",
			vi.fn(() =>
				Promise.resolve(
					new Response(body, {
						status,
						headers: { "content-type": "application/json" },
					}),
				),
			),
		);

	it("returns the story object", async () => {
		answer(JSON.stringify({ title: "T", html: "<p>x</p>" }));
		await expect(fetchArticleById("1")).resolves.toEqual({
			title: "T",
			html: "<p>x</p>",
		});
	});

	it.each(["null", "[]", "42", '"text"', "true"])(
		"fails with a retryable error when the body is %s",
		async (body) => {
			answer(body);
			const error: unknown = await fetchArticleById("1").catch((e) => e);
			expect(error).toBeInstanceOf(ApiRequestError);
			expect(canRetryArticle(error)).toBe(true);
			expect(articleErrorMessage(error)).toBe(
				articleErrorMessage(new ApiRequestError("article", 500)),
			);
		},
	);

	it("carries the HTTP status of a failed answer", async () => {
		answer("{}", 404);
		await expect(fetchArticleById("1")).rejects.toMatchObject({ status: 404 });
	});
});

describe("canRetryArticle", () => {
	it.each([429, 500, 502, 503, 504])("offers a retry for %i", (status) => {
		expect(canRetryArticle(new ApiRequestError("article", status))).toBe(true);
	});

	it.each([400, 404])("offers no retry for %i", (status) => {
		expect(canRetryArticle(new ApiRequestError("article", status))).toBe(false);
	});

	it("offers a retry for a network failure", () => {
		expect(canRetryArticle(new TypeError("Failed to fetch"))).toBe(true);
	});
});
