import {
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOAD_ERROR_TEXT } from "@/components/loadErrorText";
import { OFFLINE_TEXT, WAKE_UP_TEXT } from "@/components/wakeUpText";
import { COLD_START_HINT_MS } from "@/config/timing";
import {
	ApiRequestError,
	ARTICLE_ERROR_TEXT,
	type Article,
	articleErrorMessage,
	fetchArticleById,
} from "@/lib/api";
import { queryClient as appQueryClient } from "@/lib/query";
import ArticlePage from "./ArticlePage";
import { ARTICLE_TEXT } from "./articleText";

const SOURCE_URL = "https://news.example/story";
const STORY_ID = "6b20416016db8ddaf771b94f";
const OTHER_ID = "6b20416016db8ddaf771b950";
const SETTLE_MS = 50;
const UPSTREAM_TEXT = "getaddrinfo ENOTFOUND news.example";

/** A request the server has not answered yet. */
const NEVER = new Promise<Response>(() => {});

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
		const renderArticle = (
			state: unknown,
			id = STORY_ID,
			outside: React.ReactNode = null,
		) => {
			// The app's defaults (fresh time, no refetch on focus), with no automatic retry
			client = new QueryClient({
				defaultOptions: {
					queries: {
						...appQueryClient.getDefaultOptions().queries,
						retry: false,
					},
				},
			});
			return render(
				<QueryClientProvider client={client}>
					<MemoryRouter initialEntries={[{ pathname: `/news/${id}`, state }]}>
						{outside}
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
				expect(
					client.getQueryCache().find({ queryKey: ["feed"] })?.state.status,
				).toBe("success");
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

		describe("states", () => {
			afterEach(() => vi.useRealTimers());

			type Answer = Promise<Response>;
			/** Article answers in order (the last one repeats); the feed has no items. */
			const articleAnswers = (...answers: (() => Answer)[]) => {
				let call = 0;
				mockFetch.mockImplementation((input: RequestInfo | URL) => {
					if (!String(input).includes("/article"))
						return reply(200, { items: [] });
					const next = answers[Math.min(call, answers.length - 1)];
					call += 1;
					return next ? next() : reply(500, {});
				});
			};
			const story =
				(html: string, title = "Story title") =>
				() =>
					reply(200, { url: SOURCE_URL, title, html });
			const fail = (status: number) => () => reply(status, { error: "x" });
			/** An answer the test sends when it wants to. */
			const deferred = () => {
				let send: (r: Response) => void = () => {};
				const promise = new Promise<Response>((resolve) => {
					send = resolve;
				});
				return { answer: () => promise, send };
			};
			const retryButton = () =>
				screen.findByRole("button", { name: LOAD_ERROR_TEXT.retry });

			it.each([
				[502, ARTICLE_ERROR_TEXT.source],
				[503, ARTICLE_ERROR_TEXT.busy],
				[429, ARTICLE_ERROR_TEXT.busy],
				[500, ARTICLE_ERROR_TEXT.unavailable],
			])("%i offers «Try again»", async (status, text) => {
				articleAnswers(fail(status));
				renderArticle({ url: SOURCE_URL });
				expect(await screen.findByText(text)).toBeTruthy();
				expect(await retryButton()).toBeTruthy();
				expect(
					screen.getByRole("link", { name: ARTICLE_TEXT.original }),
				).toBeTruthy();
			});

			it("a network failure offers «Try again»", async () => {
				articleAnswers(() => Promise.reject(new TypeError("Failed to fetch")));
				renderArticle(null);
				expect(
					await screen.findByText(ARTICLE_ERROR_TEXT.unavailable),
				).toBeTruthy();
				expect(await retryButton()).toBeTruthy();
			});

			it.each([
				[404, ARTICLE_ERROR_TEXT.notInFeed],
				[400, ARTICLE_ERROR_TEXT.refused],
			])("%i offers no «Try again»", async (status, text) => {
				articleAnswers(fail(status));
				renderArticle(null);
				expect(await screen.findByText(text)).toBeTruthy();
				expect(
					screen.queryByRole("button", { name: LOAD_ERROR_TEXT.retry }),
				).toBeNull();
				expect(
					screen.getByRole("link", { name: ARTICLE_TEXT.back }),
				).toBeTruthy();
			});

			it.each([
				["null", null],
				["an array", []],
				["a number", 7],
			])(
				"a 200 body of %s is an error with «Try again», not a crash",
				async (_, body) => {
					articleAnswers(() => reply(200, body));
					renderArticle(null);
					expect(
						await screen.findByText(ARTICLE_ERROR_TEXT.unavailable),
					).toBeTruthy();
					expect(await retryButton()).toBeTruthy();
				},
			);

			it("a retry while offline says so and goes on when the network is back", async () => {
				articleAnswers(fail(502), story("<p>Text</p>", "Back again"));
				renderArticle(null);
				const button = await retryButton();
				try {
					act(() => onlineManager.setOnline(false));
					fireEvent.click(button);
					expect(await screen.findByText(OFFLINE_TEXT)).toBeVisible();
				} finally {
					act(() => onlineManager.setOnline(true));
				}
				expect(
					await screen.findByRole("heading", { name: "Back again" }),
				).toBeVisible();
			});

			it("a retry keeps the box and the focused button, ignores a second press, then focuses the story title", async () => {
				const second = deferred();
				articleAnswers(fail(502), second.answer);
				renderArticle(null);
				const button = await retryButton();
				button.focus();
				fireEvent.click(button);

				expect(await screen.findByText(LOAD_ERROR_TEXT.retrying)).toBeTruthy();
				expect(
					screen.getByRole("button", { name: LOAD_ERROR_TEXT.retry }),
				).toBe(button);
				expect(button.getAttribute("aria-disabled")).toBe("true");
				expect(document.activeElement).toBe(button);
				fireEvent.click(button);
				// Still the busy box: the second press neither asks again nor drops to the skeleton
				expect(screen.getByText(LOAD_ERROR_TEXT.retrying)).toBeTruthy();
				expect(
					screen.getByRole("button", { name: LOAD_ERROR_TEXT.retry }),
				).toBe(button);
				expect(document.activeElement).toBe(button);
				// Give a wrongly sent third request time to show up
				await act(async () => {
					await new Promise((r) => setTimeout(r, SETTLE_MS));
				});
				expect(articleRequests()).toHaveLength(2);
				expect(document.activeElement).toBe(button);

				second.send(await story("<p>Body text</p>")());
				expect(await screen.findByText("Body text")).toBeTruthy();
				const title = screen.getByRole("heading", { level: 1 });
				expect(title.textContent).toBe("Story title");
				await waitFor(() => expect(document.activeElement).toBe(title));
				expect(articleRequests()).toHaveLength(2);
			});

			it("a double click before the page re-renders sends one retry", async () => {
				const second = deferred();
				articleAnswers(fail(502), second.answer);
				renderArticle(null);
				const button = await retryButton();
				// Both clicks in one batch: the button is not marked busy yet for the second
				await act(async () => {
					button.click();
					button.click();
				});
				await new Promise((r) => setTimeout(r, SETTLE_MS));
				expect(articleRequests()).toHaveLength(2);
				second.send(await story("<p>Body text</p>")());
				expect(await screen.findByText("Body text")).toBeTruthy();
			});

			it("focus the reader moved elsewhere during the retry stays there", async () => {
				const second = deferred();
				articleAnswers(fail(502), second.answer);
				renderArticle(null, STORY_ID, <button type="button">Elsewhere</button>);
				fireEvent.click(await retryButton());
				await screen.findByText(LOAD_ERROR_TEXT.retrying);
				const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
				elsewhere.focus();

				second.send(await story("<p>Body text</p>")());
				expect(await screen.findByText("Body text")).toBeTruthy();
				// Let the focus effect run after the story's render
				await act(async () => {
					await new Promise((r) => setTimeout(r, SETTLE_MS));
				});
				expect(document.activeElement).toBe(elsewhere);
			});

			it("a failed retry shows the new error, the button active and focused; a third press asks again", async () => {
				articleAnswers(fail(502), fail(503), story("<p>Body text</p>"));
				renderArticle(null);
				const button = await retryButton();
				button.focus();
				fireEvent.click(button);

				expect(await screen.findByText(ARTICLE_ERROR_TEXT.busy)).toBeTruthy();
				expect(
					screen.getByRole("button", { name: LOAD_ERROR_TEXT.retry }),
				).toBe(button);
				expect(button.getAttribute("aria-disabled")).toBeNull();
				expect(document.activeElement).toBe(button);

				fireEvent.click(button);
				expect(await screen.findByText("Body text")).toBeTruthy();
				expect(articleRequests()).toHaveLength(3);
			});

			it("a retry that ends in 404 focuses the error's title, not the body", async () => {
				articleAnswers(fail(502), fail(404));
				renderArticle(null);
				const button = await retryButton();
				button.focus();
				fireEvent.click(button);
				expect(
					await screen.findByText(ARTICLE_ERROR_TEXT.notInFeed),
				).toBeTruthy();
				expect(
					screen.queryByRole("button", { name: LOAD_ERROR_TEXT.retry }),
				).toBeNull();
				const title = screen.getByRole("heading", { level: 1 });
				expect(title.textContent).toBe(ARTICLE_TEXT.unavailableTitle);
				await waitFor(() => expect(document.activeElement).toBe(title));
			});

			it("the network coming back does not ask again or swap the error for the skeleton", async () => {
				articleAnswers(fail(502), story("<p>Body text</p>"));
				renderArticle(null);
				expect(await retryButton()).toBeTruthy();
				try {
					act(() => onlineManager.setOnline(false));
					act(() => onlineManager.setOnline(true));
					await act(async () => {
						await new Promise((r) => setTimeout(r, SETTLE_MS));
					});
				} finally {
					onlineManager.setOnline(true);
				}
				expect(articleRequests()).toHaveLength(1);
				expect(screen.getByText(ARTICLE_ERROR_TEXT.source)).toBeTruthy();
				expect(screen.queryByText("Body text")).toBeNull();
			});

			it("a story opened again within the fresh time comes from memory, with no request", async () => {
				articleAnswers(story("<p>Body text</p>"));
				renderArticle(
					null,
					STORY_ID,
					<>
						<Link to="/">away</Link>
						<Link to={`/news/${STORY_ID}`}>back</Link>
					</>,
				);
				expect(await screen.findByText("Body text")).toBeTruthy();
				fireEvent.click(screen.getByText("away"));
				expect(screen.queryByText("Body text")).toBeNull();
				fireEvent.click(screen.getByText("back"));
				expect(screen.getByText("Body text")).toBeTruthy();
				expect(articleRequests()).toHaveLength(1);
			});

			it("leaving the page during a retry: the late answer breaks nothing", async () => {
				const errors = vi.spyOn(console, "error").mockImplementation(() => {});
				try {
					const second = deferred();
					articleAnswers(fail(502), second.answer);
					const { unmount } = renderArticle(null);
					fireEvent.click(await retryButton());
					await screen.findByText(LOAD_ERROR_TEXT.retrying);
					unmount();
					// The answer still reaches the cache because the request takes no AbortSignal; if
					// it ever does, leaving the page cancels it and this check must change
					second.send(await story("<p>Body text</p>")());
					await act(async () => {
						await new Promise((r) => setTimeout(r, SETTLE_MS));
					});
					expect(errors).not.toHaveBeenCalled();
					expect(
						client.getQueryData<Article>(["article", STORY_ID])?.title,
					).toBe("Story title");
				} finally {
					errors.mockRestore();
				}
			});

			it("a retry that ends in an empty story focuses its title", async () => {
				articleAnswers(fail(502), story(""));
				renderArticle(null);
				const button = await retryButton();
				button.focus();
				fireEvent.click(button);
				expect(await screen.findByText(ARTICLE_TEXT.empty)).toBeTruthy();
				const title = screen.getByRole("heading", { level: 1 });
				await waitFor(() => expect(document.activeElement).toBe(title));
			});

			it.each([
				["no html", { url: SOURCE_URL, title: "T" }],
				["html not a string", { url: SOURCE_URL, title: "T", html: 5 }],
				[
					"only tags and spaces",
					{ url: SOURCE_URL, title: "T", html: "<div> <br></div>" },
				],
				["only the title", { url: SOURCE_URL, title: "T", html: "<h1>T</h1>" }],
			])(
				"empty: %s → the header and the empty text with the original's hint",
				async (_, body) => {
					articleAnswers(() => reply(200, body));
					renderArticle(null);
					expect(await screen.findByText(ARTICLE_TEXT.empty)).toBeTruthy();
					expect(screen.getByText(ARTICLE_TEXT.emptyHint)).toBeTruthy();
					expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
						"T",
					);
					expect(
						screen.getByRole("link", { name: ARTICLE_TEXT.original }),
					).toBeTruthy();
					expect(
						screen.queryByRole("button", { name: LOAD_ERROR_TEXT.retry }),
					).toBeNull();
				},
			);

			it("empty without a link: no hint to open the original", async () => {
				articleAnswers(() => reply(200, { title: "T", html: "" }));
				renderArticle(null);
				expect(await screen.findByText(ARTICLE_TEXT.empty)).toBeTruthy();
				expect(screen.queryByText(ARTICLE_TEXT.emptyHint)).toBeNull();
			});

			it("success: one h1, the repeated title is gone, body headings start at h2", async () => {
				articleAnswers(
					story(
						"<h1>Same title</h1><h3>Part A</h3><p>Body text</p>",
						"Same title",
					),
				);
				renderArticle(null);
				expect(await screen.findByText("Body text")).toBeTruthy();
				expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
				expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
					"Part A",
				);
			});

			it("the card title arriving after the story drops the heading that repeats it", async () => {
				let sendFeed: (r: Response) => void = () => {};
				const feed = new Promise<Response>((resolve) => {
					sendFeed = resolve;
				});
				mockFetch.mockImplementation((input: RequestInfo | URL) =>
					String(input).includes("/article")
						? reply(200, {
								url: SOURCE_URL,
								title: "Server title | Site",
								html: "<p>Lead</p><h2>Card title</h2><p>Body text</p>",
							})
						: feed,
				);
				renderArticle(null);
				expect(await screen.findByRole("heading", { level: 2 })).toBeTruthy();

				sendFeed(
					await reply(200, {
						items: [{ id: STORY_ID, title: "Card title", link: SOURCE_URL }],
					}),
				);
				await waitFor(() =>
					expect(screen.queryByRole("heading", { level: 2 })).toBeNull(),
				);
				expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
					"Card title",
				);
			});

			it("a slow story shows the wake-up line after COLD_START_HINT_MS, gone with the answer", async () => {
				vi.useFakeTimers({ shouldAdvanceTime: true });
				const slow = deferred();
				articleAnswers(slow.answer);
				renderArticle(null);
				const region = document.querySelector('output[aria-live="polite"]');
				expect(region).toBeEmptyDOMElement();
				expect(region?.closest('[aria-busy="true"]')).toBeNull();

				act(() => vi.advanceTimersByTime(COLD_START_HINT_MS - 1));
				expect(screen.queryByText(WAKE_UP_TEXT)).toBeNull();
				act(() => vi.advanceTimersByTime(1));
				expect(screen.getByText(WAKE_UP_TEXT)).toBeTruthy();

				slow.send(await story("<p>Body text</p>")());
				expect(await screen.findByText("Body text")).toBeTruthy();
				expect(screen.queryByText(WAKE_UP_TEXT)).toBeNull();
			});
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

	it("opening another story during a retry shows that one loading, not the first one's retry", async () => {
		let asked = 0;
		mockFetch.mockImplementation((input: RequestInfo | URL) => {
			const target = String(input);
			if (!target.includes("/article")) return reply(200, { items: [] });
			if (!target.endsWith(`/article/${STORY_ID}`)) return NEVER;
			asked += 1;
			return asked === 1 ? reply(502, { error: "Bad Gateway" }) : NEVER;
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
		fireEvent.click(
			await screen.findByRole("button", { name: LOAD_ERROR_TEXT.retry }),
		);
		expect(await screen.findByText(LOAD_ERROR_TEXT.retrying)).toBeTruthy();

		fireEvent.click(screen.getByText("next"));
		expect(await screen.findByText(ARTICLE_TEXT.loading)).toBeTruthy();
		expect(screen.queryByText(LOAD_ERROR_TEXT.retrying)).toBeNull();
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
			await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
		});
		expect(screen.queryByText("First story")).toBeNull();
		expect(screen.getByText("Second story")).toBeTruthy();
	});
});

describe("article offline", () => {
	const articleCalls = () =>
		mockFetch.mock.calls.filter(([input]) => String(input).includes("/article"))
			.length;
	const renderStory = () =>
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

	afterEach(() => {
		onlineManager.setOnline(true);
		vi.useRealTimers();
	});

	it("waiting for the network: the skeleton says offline, sends nothing, loads once back online", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		mockFetch.mockImplementation((input: RequestInfo | URL) =>
			String(input).includes("/article")
				? reply(200, { url: SOURCE_URL, html: "<p>Body text</p>" })
				: reply(200, { items: [] }),
		);
		onlineManager.setOnline(false);
		renderStory();

		expect(screen.getByText(ARTICLE_TEXT.loading)).toBeTruthy();
		expect(screen.getByText(OFFLINE_TEXT)).toBeTruthy();
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS * 2));
		expect(screen.queryByText(WAKE_UP_TEXT)).toBeNull();
		expect(articleCalls()).toBe(0);

		act(() => onlineManager.setOnline(true));
		expect(await screen.findByText("Body text")).toBeTruthy();
		expect(screen.queryByText(OFFLINE_TEXT)).toBeNull();
		expect(articleCalls()).toBe(1);
	});

	it("a request that loses the network on the way shows the error, not the offline line", async () => {
		mockFetch.mockImplementation((input: RequestInfo | URL) =>
			String(input).includes("/article")
				? Promise.reject(new TypeError("Failed to fetch"))
				: reply(200, { items: [] }),
		);
		renderStory();

		expect(
			await screen.findByRole("button", { name: LOAD_ERROR_TEXT.retry }),
		).toBeTruthy();
		expect(screen.queryByText(OFFLINE_TEXT)).toBeNull();
	});
});
