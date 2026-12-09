import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ApiRequestError,
	ARTICLE_ERROR_TEXT,
	articleErrorMessage,
	fetchArticleByUrl,
} from "@/lib/api";
import ArticlePage from "./ArticlePage";

const SOURCE_URL = "https://news.example/story";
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
		const error = await fetchArticleByUrl(SOURCE_URL).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ApiRequestError);
		expect((error as ApiRequestError).status).toBe(502);
		expect((error as Error).message).not.toContain(UPSTREAM_TEXT);
	});

	it.each([
		[401, ARTICLE_ERROR_TEXT.session],
		[400, ARTICLE_ERROR_TEXT.refused],
		[429, ARTICLE_ERROR_TEXT.busy],
		[502, ARTICLE_ERROR_TEXT.source],
		[500, ARTICLE_ERROR_TEXT.unavailable],
	])("status %i → its own message", (status, text) => {
		expect(articleErrorMessage(new ApiRequestError("article", status))).toBe(
			text,
		);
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
						{ pathname: "/news/1", state: { url: SOURCE_URL, title: "Story" } },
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
			screen.getByRole("link", { name: "Open original" }).getAttribute("href"),
		).toBe(SOURCE_URL);
	});

	describe("only web links are opened", () => {
		let client: QueryClient;
		const renderArticle = (state: unknown) => {
			client = new QueryClient({
				defaultOptions: { queries: { retry: false } },
			});
			return render(
				<QueryClientProvider client={client}>
					<MemoryRouter initialEntries={[{ pathname: "/news/1", state }]}>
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
			mockFetch.mock.calls.filter(([input]) =>
				String(input).includes("/article"),
			);

		it.each([
			"javascript:alert(document.domain)",
			"  JavaScript:alert(1)",
			"data:text/html,<script>alert(1)</script>",
			42,
		])("router state url %j: no link, no article request", async (url) => {
			mockFetch.mockImplementation(() => reply(200, { items: [] }));
			renderArticle({ url, title: "Story" });
			expect(
				await screen.findByText(ARTICLE_ERROR_TEXT.missingUrl),
			).toBeTruthy();
			expect(screen.queryByRole("link", { name: "Open original" })).toBeNull();
			expect(articleRequests()).toHaveLength(0);
		});

		it("a poisoned feed item link is not opened either", async () => {
			mockFetch.mockImplementation(() =>
				reply(200, {
					items: [{ id: "1", title: "Story", link: "javascript:alert(1)" }],
				}),
			);
			renderArticle(null);
			await feedLoaded();
			expect(screen.getByText(ARTICLE_ERROR_TEXT.missingUrl)).toBeTruthy();
			expect(document.querySelector('a[href^="javascript"]')).toBeNull();
			expect(articleRequests()).toHaveLength(0);
		});

		it("a non-object router state falls back to the feed item", async () => {
			mockFetch.mockImplementation((input: RequestInfo | URL) =>
				String(input).includes("/article")
					? reply(502, { error: "Bad Gateway" })
					: reply(200, {
							items: [{ id: "1", title: "From feed", link: SOURCE_URL }],
						}),
			);
			renderArticle("not an object");
			expect(await screen.findByText(ARTICLE_ERROR_TEXT.source)).toBeTruthy();
			expect(
				screen
					.getByRole("link", { name: "Open original" })
					.getAttribute("href"),
			).toBe(SOURCE_URL);
		});
	});

	it("opening another article after an error shows that article, not the old error", async () => {
		const OTHER_URL = "https://news.example/other";
		mockFetch.mockImplementation((input: RequestInfo | URL) => {
			const target = String(input);
			if (!target.includes("/article")) return reply(200, { items: [] });
			return target.includes(encodeURIComponent(OTHER_URL))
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
						{ pathname: "/news/1", state: { url: SOURCE_URL, title: "Story" } },
					]}
				>
					<Link to="/news/2" state={{ url: OTHER_URL, title: "Other" }}>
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
});
