import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ApiRequestError,
	ARTICLE_ERROR_TEXT,
	articleErrorMessage,
	fetchArticleById,
} from "@/lib/api";
import ArticlePage, { ARTICLE_TEXT } from "./ArticlePage";

const SOURCE_URL = "https://news.example/story";
const STORY_ID = "6b20416016db8ddaf771b94f";
const OTHER_ID = "6b20416016db8ddaf771b950";
const STALE_SETTLE_MS = 50;
const UPSTREAM_TEXT = "getaddrinfo ENOTFOUND news.example";

const mockFetch = vi.fn();
const reply = (status: number, body: unknown) =>
	Promise.resolve(
		new Response(JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json" },
		}),
	);

beforeEach(() => {
	mockFetch.mockReset();
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("article errors", () => {
	it("a failed request carries its status, not the server's text", async () => {
		mockFetch.mockReturnValueOnce(
			reply(502, { error: "Bad Gateway", detail: UPSTREAM_TEXT }),
		);
		const error = await fetchArticleById(STORY_ID).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ApiRequestError);
		expect((error as ApiRequestError).status).toBe(502);
		expect((error as Error).message).not.toContain(UPSTREAM_TEXT);
	});

	it.each([
		[404, ARTICLE_ERROR_TEXT.notInFeed],
		[400, ARTICLE_ERROR_TEXT.refused],
		[429, ARTICLE_ERROR_TEXT.busy],
		[503, ARTICLE_ERROR_TEXT.busy],
		[502, ARTICLE_ERROR_TEXT.source],
		[500, ARTICLE_ERROR_TEXT.unavailable],
	])("status %i → its own message", (status, text) => {
		expect(articleErrorMessage(new ApiRequestError("article", status))).toBe(
			text,
		);
	});

	it("asks for the story by its feed id, never by a link", async () => {
		mockFetch.mockReturnValueOnce(
			reply(200, { url: SOURCE_URL, title: "Story", html: "<p>Text</p>" }),
		);
		await fetchArticleById("a/b?c");
		const [target] = mockFetch.mock.calls[0] ?? [];
		expect(String(target)).toMatch(/\/article\/a%2Fb%3Fc$/);
		expect(String(target)).not.toContain("url=");
	});

	it("anything that is not an API error gets the generic message", () => {
		expect(articleErrorMessage(new TypeError("Failed to fetch"))).toBe(
			ARTICLE_ERROR_TEXT.unavailable,
		);
	});

	it("the page explains a failing source site and links to the original", async () => {
		mockFetch.mockImplementation((input: RequestInfo | URL) =>
			String(input).includes("/article")
				? reply(502, { error: "Bad Gateway", detail: UPSTREAM_TEXT })
				: reply(200, { items: [] }),
		);
		render(
			<QueryClientProvider
				client={
					new QueryClient({ defaultOptions: { queries: { retry: false } } })
				}
			>
				<MemoryRouter
					initialEntries={[
						{
							pathname: `/news/${STORY_ID}`,
							state: { url: SOURCE_URL, title: "Story" },
						},
					]}
				>
					<Routes>
						<Route path="/news/:id" element={<ArticlePage />} />
					</Routes>
				</MemoryRouter>
			</QueryClientProvider>,
		);
		expect(await screen.findByText(ARTICLE_ERROR_TEXT.source)).toBeTruthy();
		expect(screen.queryByText(/Bad Gateway|ENOTFOUND|statusCode/)).toBeNull();
		expect(
			screen
				.getByRole("link", { name: ARTICLE_TEXT.original })
				.getAttribute("href"),
		).toBe(SOURCE_URL);
	});

	describe("loading by id", () => {
		let client: QueryClient;
		const renderArticle = (state: unknown, id = STORY_ID) => {
			client = new QueryClient({
				defaultOptions: { queries: { retry: false } },
			});
			return render(
				<QueryClientProvider client={client}>
					<MemoryRouter initialEntries={[{ pathname: `/news/${id}`, state }]}>
						<Routes>
							<Route path="/news/:id" element={<ArticlePage />} />
						</Routes>
					</MemoryRouter>
				</QueryClientProvider>,
			);
		};
		/** The feed answered and the page re-rendered with its items. */
		const feedLoaded = () =>
			waitFor(() => {
				expect(client.getQueryCache().getAll()[0]?.state.status).toBe(
					"success",
				);
			});
		const articleRequests = () =>
			mockFetch.mock.calls
				.map(([input]) => String(input))
				.filter((target) => target.includes("/article"));
		/** The article call fails with this status; the feed has these items. */
		const answer = (status: number, items: unknown[] = []) =>
			mockFetch.mockImplementation((input: RequestInfo | URL) =>
				String(input).includes("/article")
					? reply(status, { error: "Upstream", detail: UPSTREAM_TEXT })
					: reply(200, { items }),
			);

		it("asks the server for the story in the route", async () => {
			answer(502);
			renderArticle(null);
			expect(await screen.findByText(ARTICLE_ERROR_TEXT.source)).toBeTruthy();
			expect(articleRequests()).toEqual([
				expect.stringMatching(new RegExp(`/article/${STORY_ID}$`)),
			]);
		});

		it("a story no longer in the feed: says so, back to the feed, no original without a link", async () => {
			answer(404);
			renderArticle(null);
			expect(
				await screen.findByText(ARTICLE_ERROR_TEXT.notInFeed),
			).toBeTruthy();
			expect(
				screen.getByRole("link", { name: ARTICLE_TEXT.back }),
			).toBeTruthy();
			expect(
				screen.queryByRole("link", { name: ARTICLE_TEXT.original }),
			).toBeNull();
			expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
				ARTICLE_TEXT.unavailableTitle,
			);
		});

		it("an error keeps the card's title when the reader came from the feed", async () => {
			answer(404);
			renderArticle({ url: SOURCE_URL, title: "From the card" });
			expect(
				await screen.findByText(ARTICLE_ERROR_TEXT.notInFeed),
			).toBeTruthy();
			expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
				"From the card",
			);
		});

		it("a guest with a shared link gets the title and the original from the server", async () => {
			mockFetch.mockImplementation((input: RequestInfo | URL) =>
				String(input).includes("/article")
					? reply(200, {
							url: SOURCE_URL,
							title: "From the server",
							html: "<p>Story text</p>",
						})
					: reply(200, { items: [] }),
			);
			renderArticle(null);
			expect(await screen.findByText("Story text")).toBeTruthy();
			expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
				"From the server",
			);
			expect(
				screen
					.getByRole("link", { name: ARTICLE_TEXT.original })
					.getAttribute("href"),
			).toBe(SOURCE_URL);
		});

		it("a server title or body that is not text is not shown", async () => {
			mockFetch.mockImplementation((input: RequestInfo | URL) =>
				String(input).includes("/article")
					? reply(200, { url: SOURCE_URL, title: { x: 1 }, html: 42 })
					: reply(200, { items: [] }),
			);
			renderArticle(null);
			expect(
				await screen.findByRole("link", { name: ARTICLE_TEXT.original }),
			).toBeTruthy();
			expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
				ARTICLE_TEXT.defaultTitle,
			);
			expect(screen.queryByText("42")).toBeNull();
		});

		it("the card's title wins over the server's", async () => {
			mockFetch.mockImplementation((input: RequestInfo | URL) =>
				String(input).includes("/article")
					? reply(200, {
							url: SOURCE_URL,
							title: "From the server",
							html: "<p>Story text</p>",
						})
					: reply(200, { items: [] }),
			);
			renderArticle({ url: SOURCE_URL, title: "From the card" });
			expect(await screen.findByText("Story text")).toBeTruthy();
			expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
				"From the card",
			);
		});

		it.each([
			"javascript:alert(document.domain)",
			"  JavaScript:alert(1)",
			"data:text/html,<script>alert(1)</script>",
			42,
		])("router state url %j is never linked", async (url) => {
			answer(502);
			renderArticle({ url, title: "Story" });
			expect(await screen.findByText(ARTICLE_ERROR_TEXT.source)).toBeTruthy();
			expect(
				screen.queryByRole("link", { name: ARTICLE_TEXT.original }),
			).toBeNull();
			expect(articleRequests().join()).not.toContain("alert");
		});

		it("a poisoned feed item link is not linked either", async () => {
			answer(502, [
				{ id: STORY_ID, title: "Story", link: "javascript:alert(1)" },
			]);
			renderArticle(null);
			await feedLoaded();
			expect(await screen.findByText(ARTICLE_ERROR_TEXT.source)).toBeTruthy();
			// The page has rendered with the feed item (its title), and still links nothing
			await waitFor(() =>
				expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
					"Story",
				),
			);
			expect(document.querySelector('a[href^="javascript"]')).toBeNull();
			expect(
				screen.queryByRole("link", { name: ARTICLE_TEXT.original }),
			).toBeNull();
		});

		it("a server url that is not a web link is not linked", async () => {
			mockFetch.mockImplementation((input: RequestInfo | URL) =>
				String(input).includes("/article")
					? reply(200, {
							url: "javascript:alert(1)",
							title: "Story",
							html: "<p>Story text</p>",
						})
					: reply(200, { items: [] }),
			);
			renderArticle(null);
			expect(await screen.findByText("Story text")).toBeTruthy();
			expect(
				screen.queryByRole("link", { name: ARTICLE_TEXT.original }),
			).toBeNull();
		});

		it("the feed's title shows on a failed article, with one request for it", async () => {
			answer(502, [{ id: STORY_ID, title: "From feed", link: SOURCE_URL }]);
			renderArticle(null);
			await feedLoaded();
			expect(await screen.findByText(ARTICLE_ERROR_TEXT.source)).toBeTruthy();
			await waitFor(() =>
				expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
					"From feed",
				),
			);
			// One request for the story: the late feed does not start it again
			expect(articleRequests()).toHaveLength(1);
		});

		it("a refused story (400) says the link cannot be opened", async () => {
			answer(400);
			renderArticle(null);
			expect(await screen.findByText(ARTICLE_ERROR_TEXT.refused)).toBeTruthy();
		});

		it("a non-object router state falls back to the feed item", async () => {
			answer(502, [{ id: STORY_ID, title: "From feed", link: SOURCE_URL }]);
			renderArticle("not an object");
			expect(await screen.findByText(ARTICLE_ERROR_TEXT.source)).toBeTruthy();
			expect(
				(
					await screen.findByRole("link", { name: ARTICLE_TEXT.original })
				).getAttribute("href"),
			).toBe(SOURCE_URL);
		});
	});

	it("opening another article after an error shows that article, not the old error", async () => {
		const OTHER_URL = "https://news.example/other";
		mockFetch.mockImplementation((input: RequestInfo | URL) => {
			const target = String(input);
			if (!target.includes("/article")) return reply(200, { items: [] });
			return target.endsWith(`/article/${OTHER_ID}`)
				? reply(200, {
						url: OTHER_URL,
						title: "Other",
						html: "<p>Second story</p>",
					})
				: reply(502, { error: "Bad Gateway" });
		});
		render(
			<QueryClientProvider
				client={
					new QueryClient({ defaultOptions: { queries: { retry: false } } })
				}
			>
				<MemoryRouter
					initialEntries={[
						{
							pathname: `/news/${STORY_ID}`,
							state: { url: SOURCE_URL, title: "Story" },
						},
					]}
				>
					<Link
						to={`/news/${OTHER_ID}`}
						state={{ url: OTHER_URL, title: "Other" }}
					>
						next
					</Link>
					<Routes>
						<Route path="/news/:id" element={<ArticlePage />} />
					</Routes>
				</MemoryRouter>
			</QueryClientProvider>,
		);
		expect(await screen.findByText(ARTICLE_ERROR_TEXT.source)).toBeTruthy();
		fireEvent.click(screen.getByText("next"));
		expect(await screen.findByText("Second story")).toBeTruthy();
		expect(screen.queryByText(ARTICLE_ERROR_TEXT.source)).toBeNull();
	});

	it("a late answer for the story left behind never shows", async () => {
		let finishFirst: (r: Response) => void = () => {};
		mockFetch.mockImplementation((input: RequestInfo | URL) => {
			const target = String(input);
			if (!target.includes("/article")) return reply(200, { items: [] });
			if (target.endsWith(`/article/${OTHER_ID}`))
				return reply(200, { url: SOURCE_URL, html: "<p>Second story</p>" });
			return new Promise<Response>((resolve) => {
				finishFirst = resolve;
			});
		});
		render(
			<QueryClientProvider
				client={
					new QueryClient({ defaultOptions: { queries: { retry: false } } })
				}
			>
				<MemoryRouter initialEntries={[`/news/${STORY_ID}`]}>
					<Link to={`/news/${OTHER_ID}`}>next</Link>
					<Routes>
						<Route path="/news/:id" element={<ArticlePage />} />
					</Routes>
				</MemoryRouter>
			</QueryClientProvider>,
		);
		// The first story's request is out before moving on, so its late answer is really tested
		await waitFor(() =>
			expect(
				mockFetch.mock.calls.some(([input]) =>
					String(input).endsWith(`/article/${STORY_ID}`),
				),
			).toBe(true),
		);
		fireEvent.click(screen.getByText("next"));
		expect(await screen.findByText("Second story")).toBeTruthy();

		finishFirst(
			new Response(
				JSON.stringify({
					url: SOURCE_URL,
					title: "Old",
					html: "<p>First story</p>",
				}),
				{ status: 200, headers: { "content-type": "application/json" } },
			),
		);
		// Give the stale answer every chance to be read and rendered
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, STALE_SETTLE_MS));
		});
		expect(screen.queryByText("First story")).toBeNull();
		expect(screen.getByText("Second story")).toBeTruthy();
	});
});
