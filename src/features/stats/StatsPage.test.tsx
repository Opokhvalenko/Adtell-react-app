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
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOAD_ERROR_TEXT } from "@/components/loadErrorText";
import { NAV_TEXT } from "@/components/nav/navText";
import { OFFLINE_TEXT } from "@/components/wakeUpText";
import { ANALYTICS_SAVED_VIEWS } from "@/config/analytics";
import { PHONE_QUERY } from "@/lib/useMediaQuery";
import { useAuth } from "@/store/auth";
import { isDayRequest, statsAnswer, statsAnswerFor } from "@/test/statsAnswer";
import { STATS_ERROR_TEXT } from "./api";
import { PAGER_TEXT } from "./components/TablePager";
import { TABLE_TEXT } from "./components/tableText";
import { TILE_TEXT } from "./components/tileText";
import { UPDATING_TEXT } from "./components/UpdatingSign";
import StatsPage from "./StatsPage";
import type { StatRow } from "./types";

const HTTP_OK = 200;
const DEFAULT_PAGE_SIZE = 25;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;

/** Every request but the chart's own, which has its own tests (`StatsPage.chart.test.tsx`). */
const mockFetch = vi.fn<typeof fetch>();
const tableFetch: typeof fetch = async (input, init) =>
	isDayRequest(new URL(String(input), "http://x"))
		? jsonResponse(HTTP_OK, [])
		: mockFetch(input, init);

// Only the saved-views tests sign in; the rest of the page needs no account
beforeEach(() => useAuth.setState({ userId: null }));

function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

/** A stats answer with all of `rows` in its first block. */
function rowsResponse(rows: StatRow[]): Response {
	return jsonResponse(HTTP_OK, statsAnswer(rows));
}

function renderPage(client = new QueryClient()) {
	// The page's own query keeps its retry rule; a 401 is never retried, so no timers are needed
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter>
				<StatsPage />
			</MemoryRouter>
		</QueryClientProvider>,
	);
}

/** The table body only: the tiles above it show "—" for every non-success state. */
function tableBody(): HTMLElement {
	const [, body] = within(screen.getByRole("table")).getAllByRole("rowgroup");
	return body;
}

describe("StatsPage", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		vi.stubGlobal("fetch", tableFetch);
	});
	afterEach(() => vi.unstubAllGlobals());

	it("shows loading while the stats request is pending", async () => {
		mockFetch.mockReturnValue(new Promise<Response>(() => {}));
		renderPage();
		expect(await within(tableBody()).findByText("Loading…")).toBeVisible();
		expect(screen.getByRole("button", { name: "CSV" })).toBeDisabled();
	});

	it("shows the session error, never the server's text, on 401", async () => {
		mockFetch.mockResolvedValue(
			jsonResponse(HTTP_UNAUTHORIZED, { message: "jwt expired at <b>x</b>" }),
		);
		renderPage();
		const alert = await within(tableBody()).findByRole("alert");
		expect(alert).toHaveTextContent(STATS_ERROR_TEXT.session);
		expect(
			within(tableBody()).getByRole("button", { name: NAV_TEXT.signIn }),
		).toBeVisible();
		expect(
			within(tableBody()).queryByRole("button", {
				name: LOAD_ERROR_TEXT.retry,
			}),
		).toBeNull();
		expect(screen.queryByText(/jwt expired/)).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "CSV" })).toBeDisabled();
	});

	it("401, then a refresh the server could not do (503): unavailable with Try again, not Sign in", async () => {
		mockFetch.mockImplementation(async (input) =>
			jsonResponse(
				String(input).endsWith("/auth/refresh") ? 503 : HTTP_UNAUTHORIZED,
				{},
			),
		);
		// The page asks a 503 twice more; no waiting between tries here
		renderPage(
			new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } }),
		);
		const alert = await within(tableBody()).findByRole("alert");
		expect(alert).toHaveTextContent(STATS_ERROR_TEXT.unavailable);
		expect(
			within(tableBody()).getByRole("button", { name: LOAD_ERROR_TEXT.retry }),
		).toBeEnabled();
		expect(
			within(tableBody()).queryByRole("button", { name: NAV_TEXT.signIn }),
		).toBeNull();
	});

	it("asks again with Try again after an error and shows the rows", async () => {
		mockFetch
			// A 4xx is not retried by the query, and a 400 is not a session refresh either
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockResolvedValue(
				rowsResponse([
					{
						day: "2026-12-08",
						event: "noBid",
						count: 1,
						wins: 0,
						cpmAvg: null,
					},
				]),
			);
		renderPage();
		await within(tableBody()).findByRole("alert");
		fireEvent.click(
			within(tableBody()).getByRole("button", { name: "Try again" }),
		);
		expect(await within(tableBody()).findByText("No bid")).toBeVisible();
		expect(mockFetch).toHaveBeenCalledTimes(2);
	});

	it("shows the empty state for an empty range", async () => {
		mockFetch.mockResolvedValue(rowsResponse([]));
		renderPage();
		expect(await within(tableBody()).findByText("No data")).toBeVisible();
		expect(screen.getByRole("button", { name: "CSV" })).toBeDisabled();
	});

	it("shows the server rows and enables export", async () => {
		const rows: StatRow[] = [
			{
				day: "2026-12-08",
				event: "bidWon",
				adapter: "adtell",
				count: 3,
				wins: 3,
				cpmAvg: 1.5,
			},
			{
				day: "2026-12-09",
				event: "auctionEnd",
				adapter: "",
				count: 7,
				wins: 0,
				cpmAvg: null,
			},
		];
		mockFetch.mockResolvedValue(rowsResponse(rows));
		renderPage();

		const body = tableBody();
		expect(await within(body).findByText("Bid won")).toBeVisible();
		expect(within(body).getAllByRole("row")).toHaveLength(rows.length);
		expect(within(body).getByText("1.50")).toBeVisible();
		expect(screen.getByRole("button", { name: "CSV" })).toBeEnabled();

		// Same-origin endpoint with the default grouping and every metric
		const [url] = mockFetch.mock.calls[0];
		expect(String(url)).toMatch(
			/^\/api\/analytics\/stats\?.*groupBy=day%2Cevent%2Cadapter&metrics=count%2Cbids%2Cwins%2CcpmAvg&page=1&pageSize=1000$/,
		);
	});
});

/** The query the page sent last, decoded. */
function lastGroupBy(): string | null {
	// The saved-views list is not a stats query
	const stats = mockFetch.mock.calls.filter(
		([url]) => !String(url).startsWith(ANALYTICS_SAVED_VIEWS),
	);
	const [url] = stats[stats.length - 1];
	return new URL(String(url), "http://x").searchParams.get("groupBy");
}

const SIGNED_IN = "user-a";

/** Signs a user in and answers the saved-views list with `items`; other requests as before. */
function answerSavedViews(items: unknown[]): void {
	useAuth.setState({ userId: SIGNED_IN });
	const stats = mockFetch.getMockImplementation();
	mockFetch.mockImplementation(async (input, init) => {
		if (String(input).startsWith(ANALYTICS_SAVED_VIEWS)) {
			return jsonResponse(HTTP_OK, { items });
		}
		if (!stats) throw new Error("no stats answer");
		return stats(input, init);
	});
}

/** Picks a saved view by its name once the list has arrived. */
async function loadView(name: string): Promise<void> {
	const select = screen.getByRole("combobox", { name: "Saved views" });
	const option = await within(select).findByRole("option", { name });
	fireEvent.change(select, { target: { value: option.getAttribute("value") } });
}

function headerNames(): string[] {
	return screen.getAllByRole("columnheader").map((h) => h.textContent ?? "");
}

/** Waits that cross the real Group by debounce: well above it, so a slow runner does not flake. */
const AFTER_DEBOUNCE = { timeout: 3000 };

const chip = (name: string) =>
	within(screen.getByRole("group", { name: "Group by" })).getByRole("button", {
		name,
	});

/** Answers each request with rows grouped the way it asked. */
function answerByGrouping() {
	mockFetch.mockImplementation(async (input) => {
		const groupBy =
			new URL(String(input), "http://x").searchParams.get("groupBy") ?? "";
		const keys = groupBy.split(",");
		const rows: StatRow[] = Array.from({ length: 30 }, (_, i) => ({
			...(keys.includes("day") && { day: "2026-12-08" }),
			...(keys.includes("event") && { event: i === 0 ? "bidWon" : "noBid" }),
			...(keys.includes("adapter") && { adapter: "prebid" }),
			count: i + 1,
			wins: 0,
			cpmAvg: null,
		}));
		return rowsResponse(rows);
	});
}

describe("StatsPage group by", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		vi.stubGlobal("fetch", tableFetch);
		localStorage.clear();
	});
	afterEach(() => vi.unstubAllGlobals());

	it("asks in the backend order whatever the click order, once after the clicks", async () => {
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		const before = mockFetch.mock.calls.length;
		fireEvent.click(chip("Adapter"));
		fireEvent.click(chip("Day"));
		await waitFor(() => expect(lastGroupBy()).toBe("event"), AFTER_DEBOUNCE);
		expect(mockFetch.mock.calls.length).toBe(before + 1);
		fireEvent.click(chip("Day"));
		await waitFor(
			() => expect(lastGroupBy()).toBe("day,event"),
			AFTER_DEBOUNCE,
		);
	});

	it("keeps the columns of the shown rows until the new rows arrive", async () => {
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		fireEvent.click(chip("Adapter"));
		// The request waits for the debounce: the rows still have an adapter
		expect(headerNames().some((h) => h.startsWith("Adapter"))).toBe(true);
		expect(screen.getByRole("button", { name: "CSV" })).toBeDisabled();
		await waitFor(
			() =>
				expect(headerNames().some((h) => h.startsWith("Adapter"))).toBe(false),
			AFTER_DEBOUNCE,
		);
		await waitFor(
			() => expect(screen.getByRole("button", { name: "CSV" })).toBeEnabled(),
			AFTER_DEBOUNCE,
		);
	});

	it("drops the sorting on a new grouping but keeps Rows", async () => {
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		fireEvent.change(screen.getByRole("combobox", { name: PAGER_TEXT.rows }), {
			target: { value: "50" },
		});
		const events = () => screen.getByRole("columnheader", { name: "Events" });
		fireEvent.click(within(events()).getByRole("button"));
		expect(events()).toHaveAttribute("aria-sort", "descending");

		fireEvent.click(chip("Adapter"));
		await waitFor(
			() => expect(events()).toHaveAttribute("aria-sort", "none"),
			AFTER_DEBOUNCE,
		);
		expect(screen.getByRole("combobox", { name: PAGER_TEXT.rows })).toHaveValue(
			"50",
		);
	});

	it("goes back to the first page on a new grouping", async () => {
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		fireEvent.click(screen.getByRole("button", { name: "Next page" }));
		expect(screen.getByText("26–30 of 30")).toBeVisible();
		fireEvent.click(chip("Adapter"));
		await waitFor(
			() => expect(screen.getByText("1–25 of 30")).toBeVisible(),
			AFTER_DEBOUNCE,
		);
	});

	it("loads a view stored in another order in the backend order", async () => {
		answerByGrouping();
		answerSavedViews([
			{
				id: "v1",
				name: "Old",
				groupBy: ["event", "day", "foo"],
				metrics: ["count"],
			},
		]);
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		await loadView("Old");
		expect(chip("Day")).toHaveAttribute("aria-pressed", "true");
		expect(chip("Event")).toHaveAttribute("aria-pressed", "true");
		expect(chip("Adapter")).toHaveAttribute("aria-pressed", "false");
		await waitFor(
			() => expect(lastGroupBy()).toBe("day,event"),
			AFTER_DEBOUNCE,
		);
	});

	it("keeps CSV enabled when a view has the grouping already shown", async () => {
		answerByGrouping();
		answerSavedViews([
			{
				id: "v1",
				name: "Same",
				groupBy: ["adapter", "event", "day"],
				metrics: ["count"],
			},
		]);
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		await loadView("Same");
		expect(screen.getByRole("button", { name: "CSV" })).toBeEnabled();
	});
});

/** A response the test sends when it wants to: the request stays «on its way» until then. */
function heldResponse(): {
	promise: Promise<Response>;
	send: (response: Response) => Promise<void>;
} {
	let resolve: (response: Response) => void = () => {};
	const promise = new Promise<Response>((r) => {
		resolve = r;
	});
	return {
		promise,
		send: async (response) => {
			await act(async () => resolve(response));
		},
	};
}

const ROWS_OK = (): Response =>
	rowsResponse([
		{ day: "2026-12-08", event: "noBid", count: 1, wins: 0, cpmAvg: null },
	]);
const frame = () => screen.getByRole("region", { name: TABLE_TEXT.frame });
const title = () => screen.getByRole("heading", { name: "Statistics" });

/** Shows the first-load error and presses «Try again» with focus on it, as a keyboard user does. */
async function pressTryAgain(): Promise<HTMLElement> {
	await within(tableBody()).findByRole("alert");
	const button = within(tableBody()).getByRole("button", {
		name: LOAD_ERROR_TEXT.retry,
	});
	button.focus();
	fireEvent.click(button);
	return button;
}

describe("StatsPage retry and refresh", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		vi.stubGlobal("fetch", tableFetch);
		localStorage.clear();
	});
	afterEach(() => vi.unstubAllGlobals());

	it("a retry while offline says so and goes on when the network is back", async () => {
		mockFetch
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockResolvedValueOnce(ROWS_OK());
		renderPage();
		await within(tableBody()).findByRole("alert");
		try {
			act(() => onlineManager.setOnline(false));
			await pressTryAgain();
			expect(await within(tableBody()).findByText(OFFLINE_TEXT)).toBeVisible();
		} finally {
			act(() => onlineManager.setOnline(true));
		}
		await waitFor(() => expect(title()).toHaveFocus());
		expect(within(tableBody()).queryByRole("alert")).toBeNull();
	});

	it("keeps the error row and its focused button while a first-load retry runs", async () => {
		const retry = heldResponse();
		mockFetch
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise);
		renderPage();
		const button = await pressTryAgain();

		const alert = await within(tableBody()).findByRole("alert");
		await waitFor(() =>
			expect(alert).toHaveTextContent(LOAD_ERROR_TEXT.retrying),
		);
		expect(within(tableBody()).queryByText(TABLE_TEXT.loading)).toBeNull();
		expect(button).toBeInTheDocument();
		expect(button).toHaveFocus();
		expect(button).toHaveAttribute("aria-disabled", "true");
		// The alert must be read out: the frame is not busy while retrying
		expect(frame()).not.toHaveAttribute("aria-busy");

		fireEvent.click(button);
		// fetch starts a tick later; wait for it before counting
		await act(async () => {
			await new Promise((r) => setTimeout(r, 0));
		});
		expect(mockFetch).toHaveBeenCalledTimes(2);

		await retry.send(ROWS_OK());
		expect(await within(tableBody()).findByText("No bid")).toBeVisible();
		expect(title()).toHaveFocus();
	});

	it("brings the error back with the button enabled and focused when the retry fails", async () => {
		const retry = heldResponse();
		mockFetch
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise);
		renderPage();
		const button = await pressTryAgain();
		await within(tableBody()).findByText(LOAD_ERROR_TEXT.retrying);

		await retry.send(jsonResponse(HTTP_BAD_REQUEST, {}));
		const alert = within(tableBody()).getByRole("alert");
		await waitFor(() =>
			expect(alert).toHaveTextContent(STATS_ERROR_TEXT.range),
		);
		expect(button).toHaveFocus();
		expect(button).not.toHaveAttribute("aria-disabled");
	});

	it("keeps focus on the same button, now Sign in, when the retry finds the session gone", async () => {
		const retry = heldResponse();
		mockFetch
			// A 400 is not retried, so the first error shows at once
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise)
			// The refresh `apiFetch` tries after the 401
			.mockResolvedValue(jsonResponse(HTTP_UNAUTHORIZED, {}));
		renderPage();
		const button = await pressTryAgain();
		await within(tableBody()).findByText(LOAD_ERROR_TEXT.retrying);

		await retry.send(jsonResponse(HTTP_UNAUTHORIZED, {}));
		const alert = within(tableBody()).getByRole("alert");
		await waitFor(() =>
			expect(alert).toHaveTextContent(STATS_ERROR_TEXT.session),
		);
		expect(button).toHaveAccessibleName(NAV_TEXT.signIn);
		expect(button).toHaveFocus();
		expect(button).not.toHaveAttribute("aria-disabled");
	});

	it("leaves focus where the user moved it while the retry ran", async () => {
		const retry = heldResponse();
		mockFetch
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise);
		renderPage();
		await pressTryAgain();
		await within(tableBody()).findByText(LOAD_ERROR_TEXT.retrying);
		const elsewhere = chip("Event");
		elsewhere.focus();

		await retry.send(ROWS_OK());
		await within(tableBody()).findByText("No bid");
		expect(elsewhere).toHaveFocus();
	});

	it("drops «Trying again…» when the range changes during the retry", async () => {
		const retry = heldResponse();
		const newRange = heldResponse();
		mockFetch
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise)
			.mockReturnValueOnce(newRange.promise);
		renderPage();
		await pressTryAgain();
		await within(tableBody()).findByText(LOAD_ERROR_TEXT.retrying);

		fireEvent.click(screen.getByRole("button", { name: /Dates \(UTC\)/ }));
		fireEvent.click(screen.getByRole("button", { name: "Last 7 days" }));
		expect(
			await within(tableBody()).findByText(TABLE_TEXT.loading),
		).toBeVisible();
		expect(
			within(tableBody()).queryByText(LOAD_ERROR_TEXT.retrying),
		).toBeNull();

		// The new range answers first; the old retry settling after it must not move focus
		await newRange.send(ROWS_OK());
		expect(await within(tableBody()).findByText("No bid")).toBeVisible();
		await retry.send(ROWS_OK());
		expect(title()).not.toHaveFocus();
		expect(
			within(tableBody()).queryByText(LOAD_ERROR_TEXT.retrying),
		).toBeNull();
	});

	it("retries an error that came after rows were shown", async () => {
		const client = new QueryClient();
		const retry = heldResponse();
		mockFetch
			.mockResolvedValueOnce(ROWS_OK())
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise);
		renderPage(client);
		await within(tableBody()).findByText("No bid");
		await act(async () => {
			await client.refetchQueries({ queryKey: ["stats"] });
		});

		const button = await pressTryAgain();
		await within(tableBody()).findByText(LOAD_ERROR_TEXT.retrying);
		expect(button).toHaveFocus();
		expect(button).toHaveAttribute("aria-disabled", "true");
		// Here the query keeps its error while fetching, so a missing error cannot stop a restart:
		// a second press must start no extra request (either retry guard is enough for that)
		fireEvent.click(button);
		await act(async () => {
			await new Promise((r) => setTimeout(r, 0));
		});
		expect(mockFetch).toHaveBeenCalledTimes(3);

		await retry.send(ROWS_OK());
		expect(await within(tableBody()).findByText("No bid")).toBeVisible();
	});

	it("a failed refetch of more than a page: the footer counts no hidden rows", async () => {
		const client = new QueryClient();
		// One full page and a few rows on page 2
		const MANY = DEFAULT_PAGE_SIZE + 8;
		mockFetch
			.mockResolvedValueOnce(
				rowsResponse(
					Array.from({ length: MANY }, (_, i) => ({
						day: "2026-12-08",
						event: "noBid",
						adapter: `ad-${i}`,
						count: i,
						wins: 0,
						cpmAvg: null,
					})),
				),
			)
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}));
		renderPage(client);
		expect(
			await screen.findByText(`1–${DEFAULT_PAGE_SIZE} of ${MANY}`, {
				exact: true,
			}),
		).toBeVisible();
		await act(async () => {
			await client.refetchQueries({ queryKey: ["stats"] });
		});

		expect(await within(tableBody()).findByRole("alert")).toBeVisible();
		expect(screen.getByText("0 of 0", { exact: true })).toBeVisible();
		for (const name of [PAGER_TEXT.next, PAGER_TEXT.previous])
			expect(screen.getByRole("button", { name })).toHaveAttribute(
				"aria-disabled",
				"true",
			);
	});

	it("says «Updating…» and marks the table busy while shown rows are fetched again", async () => {
		const client = new QueryClient();
		const again = heldResponse();
		mockFetch
			.mockResolvedValueOnce(ROWS_OK())
			.mockReturnValueOnce(again.promise);
		renderPage(client);
		await within(tableBody()).findByText("No bid");
		expect(screen.queryByText(UPDATING_TEXT)).toBeNull();
		expect(frame()).not.toHaveAttribute("aria-busy");

		act(() => {
			void client.refetchQueries({ queryKey: ["stats"] });
		});
		const sign = await findControlsSign();
		expect(sign).toBeVisible();
		// Above the rows, where they change; the table footer can be below the fold
		expect(
			sign.compareDocumentPosition(frame()) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(frame()).toHaveAttribute("aria-busy", "true");
		// The rows stay readable meanwhile
		expect(within(tableBody()).getByText("No bid")).toBeVisible();

		await again.send(ROWS_OK());
		await waitFor(() => expect(screen.queryByText(UPDATING_TEXT)).toBeNull());
		expect(frame()).not.toHaveAttribute("aria-busy");
	});

	it("says «Updating…» while a Group by change waits, never with the loading row", async () => {
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		// Checked on every change of the page, not only when waitFor polls
		let shownTogether = false;
		const observer = new MutationObserver(() => {
			const loading = within(tableBody()).queryByText(TABLE_TEXT.loading);
			if (loading && screen.queryByText(UPDATING_TEXT)) {
				shownTogether = true;
			}
		});
		observer.observe(document.body, {
			subtree: true,
			childList: true,
			characterData: true,
		});
		try {
			fireEvent.click(chip("Adapter"));
			expect(controlsSign()).toBeVisible();
			// The new grouping arrives: no Adapter column, its rows shown, the sign gone
			await waitFor(() => {
				expect(lastGroupBy()).not.toContain("adapter");
				expect(headerNames().some((h) => h.startsWith("Adapter"))).toBe(false);
				expect(screen.queryByText(UPDATING_TEXT)).toBeNull();
			}, AFTER_DEBOUNCE);
			expect(
				within(tableBody()).getAllByText("Bid won").length,
			).toBeGreaterThan(0);
			expect(within(tableBody()).queryByText(TABLE_TEXT.loading)).toBeNull();
		} finally {
			observer.disconnect();
		}
		expect(shownTogether).toBe(false);
	});

	it("drops «Trying again…» for a Group by change during the retry, and keeps focus", async () => {
		const retry = heldResponse();
		mockFetch
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise)
			.mockResolvedValueOnce(ROWS_OK());
		renderPage();
		await pressTryAgain();
		await within(tableBody()).findByText(LOAD_ERROR_TEXT.retrying);

		fireEvent.click(chip("Adapter"));
		// Still the retry until the debounce ends: no «Updating…» over the error row
		expect(screen.queryByText(UPDATING_TEXT)).toBeNull();
		await waitFor(
			() => expect(within(tableBody()).getByText("No bid")).toBeVisible(),
			AFTER_DEBOUNCE,
		);
		expect(lastGroupBy()).not.toContain("adapter");
		expect(
			within(tableBody()).queryByText(LOAD_ERROR_TEXT.retrying),
		).toBeNull();

		// The old retry settling later must not move focus
		await retry.send(ROWS_OK());
		expect(title()).not.toHaveFocus();
		expect(
			within(tableBody()).queryByText(LOAD_ERROR_TEXT.retrying),
		).toBeNull();
	});

	it("shows «No data» and focuses the title when the retry finds an empty range", async () => {
		const retry = heldResponse();
		mockFetch
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise);
		renderPage();
		await pressTryAgain();
		await within(tableBody()).findByText(LOAD_ERROR_TEXT.retrying);

		await retry.send(rowsResponse([]));
		expect(
			await within(tableBody()).findByText(TABLE_TEXT.empty),
		).toBeVisible();
		expect(within(tableBody()).queryByRole("alert")).toBeNull();
		expect(title()).toHaveFocus();
	});

	it("says no «Updating…» for a Group by change over the error row", async () => {
		mockFetch.mockResolvedValue(jsonResponse(HTTP_BAD_REQUEST, {}));
		renderPage();
		await within(tableBody()).findByRole("alert");
		fireEvent.click(chip("Adapter"));
		expect(screen.queryByText(UPDATING_TEXT)).toBeNull();
	});

	it("says no «Updating…» for a Group by change over the first loading row", async () => {
		mockFetch.mockReturnValue(new Promise<Response>(() => {}));
		renderPage();
		await within(tableBody()).findByText(TABLE_TEXT.loading);
		fireEvent.click(chip("Adapter"));
		expect(screen.queryByText(UPDATING_TEXT)).toBeNull();
	});
});

const csvButton = () => screen.getByRole("button", { name: "CSV" });
const noticeLine = () => document.querySelector("output");
/** «Updating…» stands above the cards and under Group by; this is the lower one. */
const controlsSign = () =>
	within(screen.getByRole("group", { name: "Group by" })).getByText(
		UPDATING_TEXT,
	);
const findControlsSign = () => waitFor(controlsSign);
/** A card: its label and number. */
const tile = (label: string) =>
	within(screen.getByRole("list", { name: TILE_TEXT.list })).getByText(label)
		.parentElement;

/** `count` rows, each with its own number in Events, in Bids and in Adapter, asked by block. */
function manyRows(count: number): StatRow[] {
	return Array.from({ length: count }, (_, i) => ({
		day: "2026-12-08",
		event: "noBid",
		adapter: `row-${i + 1}`,
		count: i + 1,
		bids: i + 1,
		wins: 0,
		cpmAvg: null,
	}));
}

/** The table requests the page sent, as their query params. */
function rowRequests(): URLSearchParams[] {
	return mockFetch.mock.calls
		.map(([input]) => new URL(String(input), "http://x"))
		.filter((url) => url.pathname === "/api/analytics/stats")
		.map((url) => url.searchParams);
}

const pagerButton = (name: string) => screen.getByRole("button", { name });
const rangeLabel = (text: string) => screen.findByText(text, { exact: true });
/** The adapter cells on screen, `row-1` … in the order shown. */
const shownRows = () =>
	within(tableBody())
		.getAllByText(/^row-\d+$/)
		.map((cell) => cell.textContent);
const names = (from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, i) => `row-${from + i}`);

/** Opens the page with `rows` and shows them 500 at a time. */
async function openBy500(rows: StatRow[]): Promise<void> {
	mockFetch.mockImplementation(async (input) =>
		jsonResponse(HTTP_OK, statsAnswerFor(String(input), rows)),
	);
	renderPage();
	await within(tableBody()).findByText("row-1");
	fireEvent.change(screen.getByRole("combobox", { name: PAGER_TEXT.rows }), {
		target: { value: "500" },
	});
}

function pickRange(name: string): void {
	fireEvent.click(screen.getByRole("button", { name: /Dates \(UTC\)/ }));
	fireEvent.click(screen.getByRole("button", { name }));
}

describe("StatsPage paging over blocks of 1,000 rows", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		vi.stubGlobal("fetch", tableFetch);
		localStorage.clear();
	});
	afterEach(() => vi.unstubAllGlobals());

	it("shows rows 1,000 and 1,001 once each: no row repeated or lost over the block's edge", async () => {
		await openBy500(manyRows(1001));
		await rangeLabel("1–500 of 1,001");
		const seen = shownRows();
		fireEvent.click(pagerButton(PAGER_TEXT.next));
		await rangeLabel("501–1,000 of 1,001");
		seen.push(...shownRows());
		// Inside the block no request is made
		expect(rowRequests()).toHaveLength(1);

		fireEvent.click(pagerButton(PAGER_TEXT.next));
		await rangeLabel("1,001–1,001 of 1,001");
		seen.push(...shownRows());
		expect(seen).toEqual(names(1, 1001));
		expect(pagerButton(PAGER_TEXT.next)).toHaveAttribute(
			"aria-disabled",
			"true",
		);
		expect(
			rowRequests().map((p) => [p.get("page"), p.get("pageSize")]),
		).toEqual([
			["1", "1000"],
			["2", "1000"],
		]);
	});

	it("the cards count all rows, not the loaded thousand", async () => {
		await openBy500(manyRows(1001));
		// 1 + 2 + … + 1001
		expect(tile("Bids")).toHaveTextContent("501,501");
	});

	it("keeps the old rows, their label and the focus on Next until the new thousand comes", async () => {
		const rows = manyRows(1001);
		await openBy500(rows);
		fireEvent.click(pagerButton(PAGER_TEXT.next));
		await rangeLabel("501–1,000 of 1,001");
		const second = heldResponse();
		mockFetch.mockReturnValueOnce(second.promise);
		const next = pagerButton(PAGER_TEXT.next);
		next.focus();
		fireEvent.click(next);

		const sign = await screen.findByText(UPDATING_TEXT);
		// Beside the pressed button, below the rows
		expect(
			sign.compareDocumentPosition(frame()) & Node.DOCUMENT_POSITION_PRECEDING,
		).toBeTruthy();
		expect(shownRows()).toEqual(names(501, 1000));
		expect(screen.getByText("501–1,000 of 1,001")).toBeVisible();
		expect(next).toHaveFocus();
		expect(next).toHaveAttribute("aria-disabled", "true");
		expect(pagerButton("Copy CSV to clipboard")).toBeDisabled();
		expect(csvButton()).toBeDisabled();
		// Presses meanwhile move nothing
		fireEvent.click(next);
		fireEvent.click(pagerButton(PAGER_TEXT.previous));

		await second.send(jsonResponse(HTTP_OK, statsAnswer(rows, 2)));
		await rangeLabel("1,001–1,001 of 1,001");
		expect(screen.queryByText(UPDATING_TEXT)).toBeNull();
		expect(csvButton()).toBeEnabled();
	});

	it("Previous from row 1,001 shows rows 501–1,000 again", async () => {
		await openBy500(manyRows(1001));
		fireEvent.click(pagerButton(PAGER_TEXT.next));
		fireEvent.click(pagerButton(PAGER_TEXT.next));
		await rangeLabel("1,001–1,001 of 1,001");
		fireEvent.click(pagerButton(PAGER_TEXT.previous));
		await rangeLabel("501–1,000 of 1,001");
		expect(shownRows()).toEqual(names(501, 1000));
	});

	it("a new range keeps the old page on screen, then starts at page 1", async () => {
		const rows = manyRows(1001);
		await openBy500(rows);
		fireEvent.click(pagerButton(PAGER_TEXT.next));
		await rangeLabel("501–1,000 of 1,001");
		const newRange = heldResponse();
		mockFetch.mockReturnValueOnce(newRange.promise);
		pickRange("Last 7 days");

		const sign = await findControlsSign();
		expect(
			sign.compareDocumentPosition(frame()) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(shownRows()).toEqual(names(501, 1000));
		expect(within(tableBody()).queryByText(TABLE_TEXT.loading)).toBeNull();

		await newRange.send(jsonResponse(HTTP_OK, statsAnswer(rows)));
		await rangeLabel("1–500 of 1,001");
	});

	it("an error replaces the old rows, and Try again keeps its focused button", async () => {
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		const retry = heldResponse();
		mockFetch
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise);
		fireEvent.click(chip("Adapter"));
		await waitFor(
			() => expect(within(tableBody()).getByRole("alert")).toBeVisible(),
			AFTER_DEBOUNCE,
		);
		expect(within(tableBody()).queryByText("Bid won")).toBeNull();
		expect(tile("Bids")).toHaveTextContent("—");

		const button = await pressTryAgain();
		await within(tableBody()).findByText(LOAD_ERROR_TEXT.retrying);
		// The rows from before the error are still in memory; they must not come back meanwhile
		expect(button).toBeInTheDocument();
		expect(button).toHaveFocus();
		expect(tile("Bids")).toHaveTextContent("—");
		expect(headerNames().some((h) => h.startsWith("Adapter"))).toBe(false);

		await retry.send(
			rowsResponse([
				{ day: "2026-12-08", event: "noBid", count: 1, wins: 0, cpmAvg: null },
			]),
		);
		expect(await within(tableBody()).findByText("No bid")).toBeVisible();
		expect(title()).toHaveFocus();
	});

	it("shows the last page there is when rows disappeared meanwhile", async () => {
		await openBy500(manyRows(1001));
		fireEvent.click(pagerButton(PAGER_TEXT.next));
		// By the time the second thousand is asked for, only 700 rows are left
		mockFetch.mockImplementation(async (input) =>
			jsonResponse(HTTP_OK, statsAnswerFor(String(input), manyRows(700))),
		);
		let saidEmpty = false;
		const observer = new MutationObserver(() => {
			if (screen.queryByText(TABLE_TEXT.empty)) saidEmpty = true;
		});
		observer.observe(document.body, { subtree: true, childList: true });
		fireEvent.click(pagerButton(PAGER_TEXT.next));
		// The count from before is not shown again: block 1 is asked for anew
		await rangeLabel("501–700 of 700");
		observer.disconnect();
		expect(saidEmpty).toBe(false);
		expect(shownRows()).toEqual(names(501, 700));
		expect(pagerButton(PAGER_TEXT.next)).toHaveAttribute(
			"aria-disabled",
			"true",
		);
	});

	it.each([
		["still loading", () => new Promise<Response>(() => {})],
		["failed", async () => jsonResponse(HTTP_BAD_REQUEST, {})],
	])(
		"another range and back starts at page 1, also when the other one is %s",
		async (_, other) => {
			await openBy500(manyRows(700));
			pickRange("Last 7 days");
			await waitFor(() => expect(csvButton()).toBeEnabled());
			fireEvent.click(pagerButton(PAGER_TEXT.next));
			await rangeLabel("501–700 of 700");
			mockFetch.mockImplementationOnce(other);
			pickRange("Yesterday");
			await waitFor(() => expect(rowRequests()).toHaveLength(3));
			pickRange("Last 7 days");
			await rangeLabel("1–500 of 700");
		},
	);

	it("rows from before an error do not come back while other rows load", async () => {
		await openBy500(manyRows(3));
		mockFetch.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}));
		pickRange("Last 7 days");
		await within(tableBody()).findByRole("alert");
		const held = heldResponse();
		mockFetch.mockReturnValueOnce(held.promise);
		pickRange("Yesterday");
		expect(
			await within(tableBody()).findByText(TABLE_TEXT.loading),
		).toBeVisible();
		expect(tile("Bids")).toHaveTextContent("—");
		await held.send(rowsResponse(manyRows(2)));
		await rangeLabel("1–2 of 2");
	});

	it("a failed page turn keeps the focus on Next, and its retry says «Trying again…» only", async () => {
		const rows = manyRows(1001);
		await openBy500(rows);
		fireEvent.click(pagerButton(PAGER_TEXT.next));
		mockFetch.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}));
		const next = pagerButton(PAGER_TEXT.next);
		next.focus();
		fireEvent.click(next);
		await within(tableBody()).findByRole("alert");
		expect(next).toHaveFocus();
		expect(next).toHaveAttribute("aria-disabled", "true");
		expect(next).not.toBeDisabled();

		const retry = heldResponse();
		mockFetch.mockReturnValueOnce(retry.promise);
		await pressTryAgain();
		await within(tableBody()).findByText(LOAD_ERROR_TEXT.retrying);
		expect(screen.queryByText(UPDATING_TEXT)).toBeNull();
		await retry.send(jsonResponse(HTTP_OK, statsAnswer(rows, 2)));
		await rangeLabel("1,001–1,001 of 1,001");
	});

	it("sorts up to 1,000 rows; above that clears the sorting and says why", async () => {
		await openBy500(manyRows(1000));
		const events = () => screen.getByRole("columnheader", { name: "Events" });
		const sort = () => within(events()).getByRole("button");
		fireEvent.click(pagerButton(PAGER_TEXT.next));
		fireEvent.click(sort());
		// All rows are sorted, not the page on screen, and the reader sees the top
		expect(shownRows()[0]).toBe("row-1000");
		await rangeLabel("1–500 of 1,000");
		expect(screen.queryByText(TABLE_TEXT.tooManyToSort)).toBeNull();

		mockFetch.mockImplementation(async (input) =>
			jsonResponse(HTTP_OK, statsAnswerFor(String(input), manyRows(1001))),
		);
		pickRange("Last 7 days");
		await rangeLabel("1–500 of 1,001");
		expect(events()).toHaveAttribute("aria-sort", "none");
		expect(sort()).toHaveAttribute("aria-disabled", "true");
		expect(sort()).toHaveAccessibleDescription(TABLE_TEXT.tooManyToSort);
		fireEvent.click(sort());
		expect(shownRows()[0]).toBe("row-1");

		mockFetch.mockImplementation(async (input) =>
			jsonResponse(HTTP_OK, statsAnswerFor(String(input), manyRows(3))),
		);
		pickRange("Yesterday");
		await rangeLabel("1–3 of 3");
		expect(events()).toHaveAttribute("aria-sort", "none");
		expect(sort()).not.toHaveAttribute("aria-disabled");
	});

	it("Copy names the rows when it is not all of them", async () => {
		const writeText = vi.fn((_text: string) => Promise.resolve());
		vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
		await openBy500(manyRows(1001));
		fireEvent.click(pagerButton("Copy CSV to clipboard"));
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent("Copied rows 1–1,000 of 1,001."),
		);
		// The header line and a thousand rows
		expect(writeText.mock.calls[0][0].split("\n")).toHaveLength(1001);
	});

	it("Rows keeps the first row on screen", async () => {
		await openBy500(manyRows(1001));
		fireEvent.click(pagerButton(PAGER_TEXT.next));
		fireEvent.change(screen.getByRole("combobox", { name: PAGER_TEXT.rows }), {
			target: { value: "25" },
		});
		await rangeLabel("501–525 of 1,001");
	});

	describe("on a phone", () => {
		let isPhone = true;
		const listeners = new Set<() => void>();
		const turn = (toPhone: boolean) =>
			act(() => {
				isPhone = toPhone;
				for (const listener of listeners) listener();
			});
		const openOnPhone = (count: number) => {
			mockFetch.mockImplementation(async (input) =>
				jsonResponse(HTTP_OK, statsAnswerFor(String(input), manyRows(count))),
			);
			renderPage();
		};
		beforeEach(() => {
			isPhone = true;
			vi.stubGlobal("matchMedia", (query: string) => ({
				matches: query === PHONE_QUERY && isPhone,
				addEventListener: (_: string, listener: () => void) =>
					listeners.add(listener),
				removeEventListener: (_: string, listener: () => void) =>
					listeners.delete(listener),
			}));
		});

		it("a page has 10 rows; turned on its side 25, with the first row kept, and 10 again", async () => {
			openOnPhone(60);
			await rangeLabel("1–10 of 60");
			for (const range of ["11–20 of 60", "21–30 of 60", "31–40 of 60"]) {
				fireEvent.click(pagerButton(PAGER_TEXT.next));
				await rangeLabel(range);
			}
			turn(false);
			await rangeLabel("26–50 of 60");
			turn(true);
			await rangeLabel("31–40 of 60");
		});

		/** Next at row 1,000, with the answer held back; returns the function that sends it. */
		async function turnAtRow1000() {
			openOnPhone(1001);
			await rangeLabel("1–10 of 1,001");
			const size = screen.getByRole("combobox", { name: PAGER_TEXT.rows });
			fireEvent.change(size, { target: { value: "500" } });
			fireEvent.click(pagerButton(PAGER_TEXT.next));
			await rangeLabel("501–1,000 of 1,001");
			let send = () => {};
			const held = new Promise<void>((done) => {
				send = done;
			});
			mockFetch.mockImplementation(async (input) => {
				await held;
				return jsonResponse(
					HTTP_OK,
					statsAnswerFor(String(input), manyRows(1001)),
				);
			});
			const next = pagerButton(PAGER_TEXT.next);
			next.focus();
			fireEvent.click(next);
			await screen.findByText(UPDATING_TEXT);
			expect(next).toHaveFocus();
			return send;
		}
		const rowList = () => screen.getByRole("list", { name: TABLE_TEXT.rows });

		it("a slow turn: the focus waits on Next and goes to the list with the rows", async () => {
			const send = await turnAtRow1000();
			send();
			await rangeLabel("1,001–1,001 of 1,001");
			expect(rowList()).toHaveFocus();
		});

		it("other dates chosen during a slow turn: page 1, and the focus is not taken to the list", async () => {
			const send = await turnAtRow1000();
			pickRange("Yesterday");
			send();
			await rangeLabel("1–500 of 1,001");
			expect(rowList()).not.toHaveFocus();
		});

		it("the reader's own number of rows wins, on both sides", async () => {
			openOnPhone(60);
			await rangeLabel("1–10 of 60");
			fireEvent.change(
				screen.getByRole("combobox", { name: PAGER_TEXT.rows }),
				{ target: { value: "50" } },
			);
			await rangeLabel("1–50 of 60");
			turn(false);
			await rangeLabel("1–50 of 60");
		});
	});
});

describe("StatsPage slices", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		vi.stubGlobal("fetch", tableFetch);
		localStorage.clear();
	});
	afterEach(() => vi.unstubAllGlobals());

	it("asks for Hour, Creative ID and CPM in the backend's order", async () => {
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		expect(lastGroupBy()).toBe("day,event,adapter");
		expect(rowRequests()).toHaveLength(1);
		for (const name of ["CPM", "Creative ID", "Hour"])
			fireEvent.click(chip(name));
		await waitFor(
			() => expect(lastGroupBy()).toBe("day,hour,event,adapter,creativeId,cpm"),
			AFTER_DEBOUNCE,
		);
	});

	it("one slice alone: only its key is asked for, and the cell shows the answer", async () => {
		mockFetch.mockImplementation(async (input) => {
			const url = String(input);
			const groupBy = new URL(url, "http://x").searchParams.get("groupBy");
			return rowsResponse(
				groupBy === "cpm"
					? [{ cpm: 2.6, count: 7, wins: 7, cpmAvg: 2.6 }]
					: [{ event: "bidWon", count: 1, wins: 1, cpmAvg: 1 }],
			);
		});
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		fireEvent.click(chip("CPM"));
		for (const name of ["Day", "Event", "Adapter"]) fireEvent.click(chip(name));
		await waitFor(() => expect(lastGroupBy()).toBe("cpm"), AFTER_DEBOUNCE);
		await waitFor(() =>
			expect(headerNames()).toEqual([
				"CPM, USD",
				"Events",
				"Bids",
				"Wins",
				"eCPM, USD",
				"Revenue, USD",
			]),
		);
		expect(
			within(tableBody())
				.getAllByRole("cell")
				.map((c) => c.textContent),
		).toEqual(["2.60", "7", "7", "7", "2.60", "0.018"]);
	});
});
