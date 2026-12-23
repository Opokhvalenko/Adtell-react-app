import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";
import {
	ApiRequestError,
	articleErrorMessage,
	canRetryArticle,
	fetchArticleById,
	fetchFeed,
	isMalformedResponse,
} from "./api";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

beforeEach(() => vi.mocked(reportError).mockReset());
afterEach(() => vi.unstubAllGlobals());

/** The fetch answers `body` as it is (so it can be invalid JSON) with status 200. */
function answerRaw(body: string): void {
	vi.stubGlobal(
		"fetch",
		vi.fn(() =>
			Promise.resolve(
				new Response(body, {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
			),
		),
	);
}

const STORY = {
	id: "1",
	feedId: "f",
	title: "T",
	link: "https://a.dev/1",
	createdAt: "2025-10-05T20:04:34Z",
	image: null,
};

describe("fetchFeed with a body of an unexpected shape", () => {
	it.each([
		["null", "null"],
		["an array", "[]"],
		["text", '"x"'],
		["items not a list", JSON.stringify({ items: {} })],
		["items null", JSON.stringify({ items: null })],
		["items that are not stories", JSON.stringify({ items: [null, 5] })],
		["invalid JSON", "{"],
		[
			"stories that all lack a link",
			JSON.stringify({
				items: [
					{ ...STORY, link: undefined },
					{ ...STORY, id: "2", link: undefined },
				],
			}),
		],
	])("%s is a malformed-answer error, reported once", async (_case, body) => {
		answerRaw(body);
		const error: unknown = await fetchFeed().catch((e: unknown) => e);
		expect(error).toEqual(new ApiRequestError("feed", 0));
		expect(isMalformedResponse(error)).toBe(true);
		expect(reportError).toHaveBeenCalledTimes(1);
	});

	it.each([
		["no id", { ...STORY, id: undefined }],
		["an empty id", { ...STORY, id: "" }],
		["a number as title", { ...STORY, title: 5 }],
		["no link", { ...STORY, link: undefined }],
		["an empty link", { ...STORY, link: "" }],
		["a number as link", { ...STORY, link: 5 }],
	])(
		"a story with %s is skipped and counted, the rest shown",
		async (_case, bad) => {
			answerRaw(JSON.stringify({ items: [STORY, bad] }));
			const { items } = await fetchFeed();
			expect(items.map((it) => it.id)).toEqual(["1"]);
			expect(reportError).toHaveBeenCalledTimes(1);
			const [, extra] = vi.mocked(reportError).mock.calls[0];
			expect(extra).toMatchObject({ where: "fetchFeed", skipped: 1 });
		},
	);

	it("never puts a story's title or link in the report", async () => {
		answerRaw(
			JSON.stringify({
				items: [
					STORY,
					{
						...STORY,
						id: "",
						title: "Secret title",
						link: "https://x.dev/secret",
					},
				],
			}),
		);
		// One good story, so the feed loads and the skipped one is reported
		await fetchFeed();
		expect(reportError).toHaveBeenCalledTimes(1);
		const sent = JSON.stringify(vi.mocked(reportError).mock.calls);
		expect(sent).not.toContain("Secret title");
		expect(sent).not.toContain("x.dev/secret");
	});

	it("a feed with no items, or no items field, is an empty feed, not an error", async () => {
		answerRaw(JSON.stringify({ items: [] }));
		await expect(fetchFeed()).resolves.toMatchObject({ items: [] });
		answerRaw("{}");
		await expect(fetchFeed()).resolves.toMatchObject({ items: [] });
		expect(reportError).not.toHaveBeenCalled();
	});

	it("a story with an empty title is kept: the backend may send one", async () => {
		answerRaw(JSON.stringify({ items: [{ ...STORY, title: "" }] }));
		const { items } = await fetchFeed();
		expect(items).toHaveLength(1);
		expect(reportError).not.toHaveBeenCalled();
	});
});

describe("isMalformedResponse", () => {
	it("is true only for an answer of the wrong shape", () => {
		expect(isMalformedResponse(new ApiRequestError("feed", 0))).toBe(true);
		expect(isMalformedResponse(new ApiRequestError("feed", 500))).toBe(false);
		expect(isMalformedResponse(new TypeError("Failed to fetch"))).toBe(false);
	});
});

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

	it("invalid JSON is a malformed answer, not a crash", async () => {
		answer("{");
		await expect(fetchArticleById("1")).rejects.toEqual(
			new ApiRequestError("article", 0),
		);
	});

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
