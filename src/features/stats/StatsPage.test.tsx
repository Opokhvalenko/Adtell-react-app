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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NAV_TEXT } from "@/components/nav/navText";
import { ANALYTICS_SAVED_VIEWS } from "@/config/analytics";
import { useAuth } from "@/store/auth";
import {
	csvBytes,
	csvResponse,
	nextTask,
	readBytes,
	stubDownload,
} from "@/test/stubDownload";
import { STATS_ERROR_TEXT } from "./api";
import { EXPORT_TEXT } from "./components/Controls";
import { TILE_TEXT } from "./components/MetricTiles";
import { DEFAULT_PAGE_SIZE, TABLE_TEXT } from "./components/StatsTable";
import StatsPage, { EXPORT_NOTICE } from "./StatsPage";
import type { StatRow } from "./types";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;

const mockFetch = vi.fn<typeof fetch>();

// Only the saved-views tests sign in; the rest of the page needs no account
beforeEach(() => useAuth.setState({ userId: null }));

function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

function renderPage(client = new QueryClient()) {
	// The page's own query keeps its retry rule; a 401 is never retried, so no timers are needed
	return render(
		<QueryClientProvider client={client}>
			<StatsPage />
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
		vi.stubGlobal("fetch", mockFetch);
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
			within(alert).getByRole("button", { name: NAV_TEXT.signIn }),
		).toBeVisible();
		expect(
			within(alert).queryByRole("button", { name: TABLE_TEXT.retry }),
		).toBeNull();
		expect(screen.queryByText(/jwt expired/)).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "CSV" })).toBeDisabled();
	});

	it("asks again with Try again after an error and shows the rows", async () => {
		mockFetch
			// A 4xx is not retried by the query, and a 400 is not a session refresh either
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockResolvedValue(
				jsonResponse(HTTP_OK, [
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
		const alert = await within(tableBody()).findByRole("alert");
		fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
		expect(await within(tableBody()).findByText("No bid")).toBeVisible();
		expect(mockFetch).toHaveBeenCalledTimes(2);
	});

	it("shows the empty state for an empty range", async () => {
		mockFetch.mockResolvedValue(jsonResponse(HTTP_OK, []));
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
		mockFetch.mockResolvedValue(jsonResponse(HTTP_OK, rows));
		renderPage();

		const body = tableBody();
		expect(await within(body).findByText("Bid won")).toBeVisible();
		expect(within(body).getAllByRole("row")).toHaveLength(rows.length);
		expect(within(body).getByText("1.50")).toBeVisible();
		expect(screen.getByRole("button", { name: "CSV" })).toBeEnabled();

		// Same-origin endpoint with the default grouping and every metric
		const [url] = mockFetch.mock.calls[0];
		expect(String(url)).toMatch(
			/^\/api\/analytics\/stats\?.*groupBy=day%2Cevent%2Cadapter&metrics=count%2Cwins%2CcpmAvg&limit=100$/,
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
		return jsonResponse(HTTP_OK, rows);
	});
}

describe("StatsPage group by", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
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

	it("drops filters and page on a new grouping but keeps Rows", async () => {
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		fireEvent.change(screen.getByRole("combobox", { name: "Rows" }), {
			target: { value: "50" },
		});
		fireEvent.change(screen.getByRole("textbox", { name: "Filter Event" }), {
			target: { value: "no bid" },
		});
		expect(within(tableBody()).queryByText("Bid won")).not.toBeInTheDocument();

		fireEvent.click(chip("Adapter"));
		await waitFor(
			() => expect(within(tableBody()).getByText("Bid won")).toBeVisible(),
			AFTER_DEBOUNCE,
		);
		expect(screen.getByRole("textbox", { name: "Filter Event" })).toHaveValue(
			"",
		);
		expect(screen.getByRole("combobox", { name: "Rows" })).toHaveValue("50");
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

	it("turns the chart off when the rows have no day, and says why", async () => {
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		const chart = screen.getByRole("button", { name: "Chart" });
		expect(chart).toBeEnabled();
		expect(chart).not.toHaveAttribute("aria-disabled");

		fireEvent.click(chip("Day"));
		// Focusable, with the reason as its description; a click opens nothing
		await waitFor(
			() =>
				expect(chart).toHaveAccessibleDescription(EXPORT_TEXT.chartNeedsDay),
			AFTER_DEBOUNCE,
		);
		expect(chart).toHaveAttribute("aria-disabled", "true");
		// Linked text, not only `title` (screen readers do not read `title` reliably)
		const reasonId = chart.getAttribute("aria-describedby") ?? "";
		expect(document.getElementById(reasonId)).toHaveTextContent(
			EXPORT_TEXT.chartNeedsDay,
		);
		expect(chart).not.toBeDisabled();
		fireEvent.click(chart);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		fireEvent.click(chip("Day"));
		await waitFor(
			() => expect(chart).not.toHaveAttribute("aria-disabled"),
			AFTER_DEBOUNCE,
		);
		await waitFor(() => expect(chart).toBeEnabled(), AFTER_DEBOUNCE);
		expect(chart).not.toHaveAccessibleDescription();
		fireEvent.click(chart);
		expect(await screen.findByRole("dialog")).toBeVisible();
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
	jsonResponse(HTTP_OK, [
		{ day: "2026-12-08", event: "noBid", count: 1, wins: 0, cpmAvg: null },
	]);
const frame = () => screen.getByRole("region", { name: TABLE_TEXT.frame });
const title = () => screen.getByRole("heading", { name: "Statistics" });

/** Shows the first-load error and presses «Try again» with focus on it, as a keyboard user does. */
async function pressTryAgain(): Promise<HTMLElement> {
	const alert = await within(tableBody()).findByRole("alert");
	const button = within(alert).getByRole("button", { name: TABLE_TEXT.retry });
	button.focus();
	fireEvent.click(button);
	return button;
}

describe("StatsPage retry and refresh", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
		localStorage.clear();
	});
	afterEach(() => vi.unstubAllGlobals());

	it("keeps the error row and its focused button while a first-load retry runs", async () => {
		const retry = heldResponse();
		mockFetch
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise);
		renderPage();
		const button = await pressTryAgain();

		const alert = await within(tableBody()).findByRole("alert");
		await waitFor(() => expect(alert).toHaveTextContent(TABLE_TEXT.retrying));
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
		await within(tableBody()).findByText(TABLE_TEXT.retrying);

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
		await within(tableBody()).findByText(TABLE_TEXT.retrying);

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
		await within(tableBody()).findByText(TABLE_TEXT.retrying);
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
		await within(tableBody()).findByText(TABLE_TEXT.retrying);

		fireEvent.click(screen.getByRole("button", { name: /Dates \(UTC\)/ }));
		fireEvent.click(screen.getByRole("button", { name: "Last 7 days" }));
		expect(
			await within(tableBody()).findByText(TABLE_TEXT.loading),
		).toBeVisible();
		expect(within(tableBody()).queryByText(TABLE_TEXT.retrying)).toBeNull();

		// The new range answers first; the old retry settling after it must not move focus
		await newRange.send(ROWS_OK());
		expect(await within(tableBody()).findByText("No bid")).toBeVisible();
		await retry.send(ROWS_OK());
		expect(title()).not.toHaveFocus();
		expect(within(tableBody()).queryByText(TABLE_TEXT.retrying)).toBeNull();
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
		await within(tableBody()).findByText(TABLE_TEXT.retrying);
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
				jsonResponse(
					HTTP_OK,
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
		expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
		expect(
			screen.getByRole("button", { name: "Previous page" }),
		).toBeDisabled();
	});

	it("says «Updating…» and marks the table busy while shown rows are fetched again", async () => {
		const client = new QueryClient();
		const again = heldResponse();
		mockFetch
			.mockResolvedValueOnce(ROWS_OK())
			.mockReturnValueOnce(again.promise);
		renderPage(client);
		await within(tableBody()).findByText("No bid");
		expect(screen.queryByText(TABLE_TEXT.updating)).toBeNull();
		expect(frame()).not.toHaveAttribute("aria-busy");

		act(() => {
			void client.refetchQueries({ queryKey: ["stats"] });
		});
		const sign = await screen.findByText(TABLE_TEXT.updating);
		expect(sign).toBeVisible();
		// Above the rows, where they change; the table footer can be below the fold
		expect(
			sign.compareDocumentPosition(frame()) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(frame()).toHaveAttribute("aria-busy", "true");
		// The rows stay readable meanwhile
		expect(within(tableBody()).getByText("No bid")).toBeVisible();

		await again.send(ROWS_OK());
		await waitFor(() =>
			expect(screen.queryByText(TABLE_TEXT.updating)).toBeNull(),
		);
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
			if (loading && screen.queryByText(TABLE_TEXT.updating)) {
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
			expect(screen.getByText(TABLE_TEXT.updating)).toBeVisible();
			// The new grouping arrives: no Adapter column, its rows shown, the sign gone
			await waitFor(() => {
				expect(lastGroupBy()).not.toContain("adapter");
				expect(headerNames().some((h) => h.startsWith("Adapter"))).toBe(false);
				expect(screen.queryByText(TABLE_TEXT.updating)).toBeNull();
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
		await within(tableBody()).findByText(TABLE_TEXT.retrying);

		fireEvent.click(chip("Adapter"));
		// Still the retry until the debounce ends: no «Updating…» over the error row
		expect(screen.queryByText(TABLE_TEXT.updating)).toBeNull();
		await waitFor(
			() => expect(within(tableBody()).getByText("No bid")).toBeVisible(),
			AFTER_DEBOUNCE,
		);
		expect(lastGroupBy()).not.toContain("adapter");
		expect(within(tableBody()).queryByText(TABLE_TEXT.retrying)).toBeNull();

		// The old retry settling later must not move focus
		await retry.send(ROWS_OK());
		expect(title()).not.toHaveFocus();
		expect(within(tableBody()).queryByText(TABLE_TEXT.retrying)).toBeNull();
	});

	it("shows «No data» and focuses the title when the retry finds an empty range", async () => {
		const retry = heldResponse();
		mockFetch
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockReturnValueOnce(retry.promise);
		renderPage();
		await pressTryAgain();
		await within(tableBody()).findByText(TABLE_TEXT.retrying);

		await retry.send(jsonResponse(HTTP_OK, []));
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
		expect(screen.queryByText(TABLE_TEXT.updating)).toBeNull();
	});

	it("says no «Updating…» for a Group by change over the first loading row", async () => {
		mockFetch.mockReturnValue(new Promise<Response>(() => {}));
		renderPage();
		await within(tableBody()).findByText(TABLE_TEXT.loading);
		fireEvent.click(chip("Adapter"));
		expect(screen.queryByText(TABLE_TEXT.updating)).toBeNull();
	});
});

const EXPORT_PATH = "/api/analytics/stats/export";
const FILE = csvBytes([
	"day,event,adapter,count,wins,cpmAvg",
	"2026-12-14,bidWon,адаптер🙂,3,3,1.25",
]);

/** The export requests the page sent, as their query params. */
function exportCalls(): URLSearchParams[] {
	return mockFetch.mock.calls
		.map(([input]) => String(input))
		.filter((url) => url.startsWith(`${EXPORT_PATH}?`))
		.map((url) => new URL(url, "http://x").searchParams);
}

/** `/stats` answers rows grouped as asked; the export answers whatever the test gives. */
function answerStatsAnd(exportAnswer: () => Promise<Response>): void {
	mockFetch.mockImplementation(async (input) => {
		const url = String(input);
		if (url.startsWith(EXPORT_PATH)) return exportAnswer();
		const groupBy = new URL(url, "http://x").searchParams.get("groupBy") ?? "";
		const keys = groupBy.split(",");
		return jsonResponse(HTTP_OK, [
			{
				...(keys.includes("day") && { day: "2026-12-08" }),
				...(keys.includes("event") && { event: "bidWon" }),
				...(keys.includes("adapter") && { adapter: "prebid" }),
				count: 3,
				wins: 3,
				cpmAvg: 1.5,
			},
		]);
	});
}

const csvButton = () => screen.getByRole("button", { name: "CSV" });
const noticeLine = () => document.querySelector("output");
const exportNotice = () => screen.getByTestId("export-notice");
const exportSignIn = () =>
	within(exportNotice()).queryByRole("button", { name: NAV_TEXT.signIn });

/** Rows for the table; the export and the refresh after it answer 401. */
function answerExportExpired(): void {
	mockFetch.mockImplementation(async (input) => {
		const url = String(input);
		if (url.startsWith(EXPORT_PATH) || url === "/api/auth/refresh")
			return jsonResponse(HTTP_UNAUTHORIZED, {});
		return jsonResponse(HTTP_OK, [
			{ event: "bidWon", count: 1, wins: 1, cpmAvg: 1 },
		]);
	});
}

async function exportExpired(): Promise<void> {
	fireEvent.click(csvButton());
	await waitFor(() =>
		expect(noticeLine()).toHaveTextContent(
			"CSV not downloaded: your session has expired. Please sign in again.",
		),
	);
	expect(exportSignIn()).toBeVisible();
}
const tile = (label: RegExp) =>
	within(screen.getByRole("group", { name: TILE_TEXT.group })).getByRole(
		"button",
		{ name: label },
	);
/** The export request leaves after the mutation's own microtask. */
async function exportSent(count: number): Promise<URLSearchParams[]> {
	await waitFor(() => expect(exportCalls()).toHaveLength(count));
	return exportCalls();
}

async function shown(): Promise<void> {
	await within(tableBody()).findAllByText("Bid won");
	await waitFor(() => expect(csvButton()).toBeEnabled());
}

describe("StatsPage CSV export", () => {
	let download: ReturnType<typeof stubDownload>;

	beforeEach(() => {
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
		localStorage.clear();
		download = stubDownload("blob:stats");
	});
	afterEach(() => {
		download.restore();
		vi.unstubAllGlobals();
	});

	it("asks the backend once with the shown filters and saves its bytes as they came", async () => {
		const answer = heldResponse();
		answerStatsAnd(() => answer.promise);
		renderPage();
		await shown();

		fireEvent.click(csvButton());
		expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.preparing);
		const [params] = await exportSent(1);
		expect(params.get("groupBy")).toBe("day,event,adapter");
		expect(params.get("metrics")).toBe("count,wins,cpmAvg");
		expect(params.get("limit")).toBe("100");
		const from = params.get("from") ?? "";
		const to = params.get("to") ?? "";
		expect(from).toMatch(/^\d{4}-\d{2}-\d{2}$/);

		await answer.send(csvResponse(FILE, { "X-Row-Limit-Reached": "false" }));
		await waitFor(() => expect(download.clicked).toHaveLength(1));
		expect(download.clicked[0].download).toBe(`stats_${from}_${to}.csv`);
		expect(download.clicked[0].href).toBe("blob:stats");
		const [blob] = download.createUrl.mock.calls[0];
		// BOM, Cyrillic and emoji intact: the page never decodes the file
		expect(await readBytes(blob)).toEqual(FILE);
		expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.done);
		// The object URL is freed (after the click task: `lib/download` tests the order)
		await nextTask();
		expect(download.revokeUrl).toHaveBeenCalledWith("blob:stats");
	});

	it("sends Group by after the chip clicks and only the shown metrics, in tile order", async () => {
		answerStatsAnd(async () => csvResponse(FILE));
		renderPage();
		await shown();
		fireEvent.click(chip("Day"));
		fireEvent.click(chip("Adapter"));
		fireEvent.click(tile(/^eCPM avg/));
		fireEvent.click(tile(/^Events/));
		fireEvent.click(tile(/^Events/));
		await waitFor(() => expect(headerNames()[0]).toBe("Event"), AFTER_DEBOUNCE);
		await waitFor(() => expect(csvButton()).toBeEnabled(), AFTER_DEBOUNCE);

		fireEvent.click(csvButton());
		await waitFor(() => expect(download.clicked).toHaveLength(1));
		const [params] = exportCalls();
		expect(params.get("groupBy")).toBe("event");
		expect(params.get("metrics")).toBe("count,wins");
	});

	it("says there may be more rows when the backend hit the limit", async () => {
		answerStatsAnd(async () =>
			csvResponse(FILE, { "X-Row-Limit-Reached": "true" }),
		);
		renderPage();
		await shown();
		fireEvent.click(csvButton());
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.mayBeMore),
		);
		expect(EXPORT_NOTICE.mayBeMore).toBe(
			"CSV has the first 100 rows; there may be more.",
		);
		expect(download.clicked).toHaveLength(1);
	});

	it("stays focused and busy while the file is prepared; another press sends nothing", async () => {
		const answer = heldResponse();
		answerStatsAnd(() => answer.promise);
		renderPage();
		await shown();
		const button = csvButton();
		button.focus();
		fireEvent.click(button);

		expect(button).toHaveAttribute("aria-disabled", "true");
		expect(button).toHaveAttribute("aria-busy", "true");
		expect(button).toBeEnabled();
		expect(button).toHaveFocus();
		expect(button).toHaveTextContent("CSV");
		expect(button.querySelector(".animate-spin")).not.toBeNull();
		await exportSent(1);
		fireEvent.click(button);
		fireEvent.click(button);
		await nextTask();
		expect(exportCalls()).toHaveLength(1);

		await answer.send(csvResponse(FILE));
		await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
		expect(button.querySelector(".animate-spin")).toBeNull();
		expect(download.clicked).toHaveLength(1);
	});

	it.each([
		["503", () => jsonResponse(503, {}), STATS_ERROR_TEXT.unavailable],
		["429", () => jsonResponse(429, {}), STATS_ERROR_TEXT.busy],
		["400", () => jsonResponse(HTTP_BAD_REQUEST, {}), STATS_ERROR_TEXT.range],
		[
			"an HTML page",
			() =>
				new Response("<!doctype html>", {
					status: HTTP_OK,
					headers: { "content-type": "text/html" },
				}),
			STATS_ERROR_TEXT.unavailable,
		],
	])(
		"a %s saves no file and says why; the button works again",
		async (_, answer, reason) => {
			answerStatsAnd(async () => answer());
			renderPage();
			await shown();
			fireEvent.click(csvButton());
			await waitFor(() =>
				expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.failed(reason)),
			);
			expect(download.clicked).toHaveLength(0);
			expect(csvButton()).not.toHaveAttribute("aria-disabled");
			expect(exportSignIn()).toBeNull();
		},
	);

	it("a network failure says statistics are unavailable", async () => {
		answerStatsAnd(() => Promise.reject(new TypeError("Failed to fetch")));
		renderPage();
		await shown();
		fireEvent.click(csvButton());
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent(
				"CSV not downloaded: statistics are temporarily unavailable.",
			),
		);
		expect(download.clicked).toHaveLength(0);
	});

	it("a session gone after the refresh says sign in again and offers Sign in after the text", async () => {
		useAuth.setState({ isLoggedIn: true, isLoading: false });
		answerExportExpired();
		renderPage();
		await shown();
		await exportExpired();
		expect(download.clicked).toHaveLength(0);
		// Beside the polite line, not inside it: the line reads only the message
		expect(within(exportNotice()).queryAllByRole("button")).toHaveLength(1);
		expect(noticeLine()?.querySelector("button")).toBeNull();
		fireEvent.click(exportSignIn() as HTMLElement);
		expect(useAuth.getState().isLoggedIn).toBe(false);
	});

	it("a range change takes Sign in away with the notice", async () => {
		answerExportExpired();
		renderPage();
		await shown();
		await exportExpired();
		fireEvent.click(screen.getByRole("button", { name: /Dates \(UTC\)/ }));
		fireEvent.click(screen.getByRole("button", { name: "Last 7 days" }));
		expect(noticeLine()).toHaveTextContent("");
		expect(exportSignIn()).toBeNull();
		// The new range's rows answer after the checks; wait for them inside the test
		await shown();
	});

	it("Copy takes Sign in away with the export notice", async () => {
		const writeText = vi.fn(() => Promise.resolve());
		vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
		answerExportExpired();
		renderPage();
		await shown();
		await exportExpired();
		fireEvent.click(
			screen.getByRole("button", { name: "Copy CSV to clipboard" }),
		);
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent("CSV copied to the clipboard."),
		);
		expect(exportSignIn()).toBeNull();
	});

	it("the same failure twice is announced twice (the line is cleared on start)", async () => {
		answerStatsAnd(async () => jsonResponse(503, {}));
		renderPage();
		await shown();
		const failed = EXPORT_NOTICE.failed(STATS_ERROR_TEXT.unavailable);
		fireEvent.click(csvButton());
		await waitFor(() => expect(noticeLine()).toHaveTextContent(failed));
		fireEvent.click(csvButton());
		expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.preparing);
		await waitFor(() => expect(noticeLine()).toHaveTextContent(failed));
		expect(exportCalls()).toHaveLength(2);
	});

	it("with every metric off, CSV and Copy say why and send nothing", async () => {
		answerStatsAnd(async () => csvResponse(FILE));
		const writeText = vi.fn(() => Promise.resolve());
		vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
		renderPage();
		await shown();
		fireEvent.click(tile(/^Events/));
		fireEvent.click(tile(/^Wins/));
		fireEvent.click(tile(/^eCPM avg/));

		const copy = screen.getByRole("button", { name: "Copy CSV to clipboard" });
		for (const button of [csvButton(), copy]) {
			expect(button).toHaveAttribute("aria-disabled", "true");
			expect(button).toHaveAccessibleDescription(EXPORT_TEXT.needsMetric);
			fireEvent.click(button);
		}
		expect(screen.getByText(EXPORT_TEXT.needsMetric)).toBeVisible();
		expect(exportCalls()).toHaveLength(0);
		expect(writeText).not.toHaveBeenCalled();
		expect(noticeLine()).toHaveTextContent("");

		fireEvent.click(tile(/^Wins/));
		expect(csvButton()).not.toHaveAttribute("aria-disabled");
		expect(screen.queryByText(EXPORT_TEXT.needsMetric)).toBeNull();
	});

	it("an export pressed under other filters keeps its file but not its notices", async () => {
		const first = heldResponse();
		const second = heldResponse();
		const answers = [first, second];
		answerStatsAnd(() => answers.shift()?.promise ?? Promise.reject());
		renderPage();
		await shown();

		// Failure after a range change: no notice
		fireEvent.click(csvButton());
		const [pressed] = await exportSent(1);
		fireEvent.click(screen.getByRole("button", { name: /Dates \(UTC\)/ }));
		fireEvent.click(screen.getByRole("button", { name: "Last 7 days" }));
		expect(noticeLine()).toHaveTextContent("");
		// Still busy with the old request: two exports never run at once. The new range is
		// loading, yet the busy button stays enabled, so it keeps the focus
		expect(csvButton()).toHaveAttribute("aria-disabled", "true");
		expect(csvButton()).toBeEnabled();
		await first.send(jsonResponse(503, {}));
		// The notice is checked after the render that ends the export, not before it
		await waitFor(() => expect(csvButton()).not.toHaveAttribute("aria-busy"));
		expect(noticeLine()).toHaveTextContent("");

		// Success after a range change: the file of the pressed range, no notice
		await shown();
		fireEvent.click(csvButton());
		const [, pressedAgain] = await exportSent(2);
		expect(pressedAgain.get("from")).not.toBe(pressed.get("from"));
		fireEvent.click(screen.getByRole("button", { name: /Dates \(UTC\)/ }));
		fireEvent.click(screen.getByRole("button", { name: "Last 30 days" }));
		await second.send(csvResponse(FILE, { "X-Row-Limit-Reached": "true" }));
		await waitFor(() => expect(download.clicked).toHaveLength(1));
		expect(download.clicked[0].download).toBe(
			`stats_${pressedAgain.get("from")}_${pressedAgain.get("to")}.csv`,
		);
		await waitFor(() => expect(csvButton()).not.toHaveAttribute("aria-busy"));
		expect(noticeLine()).toHaveTextContent("");
	});

	it("offline, the export fails at once with the unavailable message instead of waiting forever", async () => {
		answerStatsAnd(() => Promise.reject(new TypeError("Failed to fetch")));
		renderPage();
		await shown();
		onlineManager.setOnline(false);
		try {
			fireEvent.click(csvButton());
			await waitFor(() =>
				expect(noticeLine()).toHaveTextContent(
					EXPORT_NOTICE.failed(STATS_ERROR_TEXT.unavailable),
				),
			);
			expect(csvButton()).not.toHaveAttribute("aria-busy");
		} finally {
			onlineManager.setOnline(true);
		}
	});

	it("saves the file even if the page is left while it is prepared", async () => {
		const answer = heldResponse();
		answerStatsAnd(() => answer.promise);
		const { unmount } = renderPage();
		await shown();
		fireEvent.click(csvButton());
		await exportSent(1);
		unmount();

		await answer.send(csvResponse(FILE));
		await waitFor(() => expect(download.clicked).toHaveLength(1));
		expect(download.clicked[0].download).toMatch(/^stats_.+\.csv$/);
	});

	it("a file that cannot be saved says so, and the next press sends again", async () => {
		answerStatsAnd(async () => csvResponse(FILE));
		download.createUrl.mockImplementationOnce(() => {
			throw new Error("quota");
		});
		renderPage();
		await shown();
		fireEvent.click(csvButton());
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent(
				EXPORT_NOTICE.failed(STATS_ERROR_TEXT.unavailable),
			),
		);
		expect(download.clicked).toHaveLength(0);

		fireEvent.click(csvButton());
		await waitFor(() => expect(download.clicked).toHaveLength(1));
		expect(exportCalls()).toHaveLength(2);
	});

	it("two presses in one task send one request", async () => {
		const answer = heldResponse();
		answerStatsAnd(() => answer.promise);
		renderPage();
		await shown();
		// One act: no render between the presses, as with a fast double click
		act(() => {
			csvButton().click();
			csvButton().click();
		});
		await exportSent(1);
		await nextTask();
		expect(exportCalls()).toHaveLength(1);

		await answer.send(csvResponse(FILE));
		await waitFor(() => expect(download.clicked).toHaveLength(1));
		await waitFor(() => expect(csvButton()).not.toHaveAttribute("aria-busy"));
		expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.done);
	});

	it("a range change clears the notice; Copy still copies the shown rows itself", async () => {
		answerStatsAnd(async () => csvResponse(FILE));
		const writeText = vi.fn((_text: string) => Promise.resolve());
		vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
		renderPage();
		await shown();
		fireEvent.click(csvButton());
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.done),
		);
		fireEvent.click(screen.getByRole("button", { name: /Dates \(UTC\)/ }));
		fireEvent.click(screen.getByRole("button", { name: "Last 7 days" }));
		expect(noticeLine()).toHaveTextContent("");

		await shown();
		fireEvent.click(
			screen.getByRole("button", { name: "Copy CSV to clipboard" }),
		);
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent("CSV copied to the clipboard."),
		);
		expect(writeText.mock.calls[0][0]).toContain("bidWon");
		expect(exportCalls()).toHaveLength(1);
	});
	it("a metric shown or hidden clears the notice; with every metric off only the reason is seen", async () => {
		answerStatsAnd(async () => jsonResponse(503, {}));
		renderPage();
		await shown();
		fireEvent.click(csvButton());
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent(/^CSV not downloaded/),
		);

		fireEvent.click(tile(/^Wins/));
		expect(noticeLine()).toHaveTextContent("");

		answerStatsAnd(async () => csvResponse(FILE));
		fireEvent.click(csvButton());
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.done),
		);
		fireEvent.click(tile(/^Wins/));
		expect(noticeLine()).toHaveTextContent("");

		fireEvent.click(csvButton());
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.done),
		);
		fireEvent.click(tile(/^Events/));
		fireEvent.click(tile(/^Wins/));
		fireEvent.click(tile(/^eCPM avg/));
		expect(screen.getByText(EXPORT_TEXT.needsMetric)).toBeVisible();
		expect(noticeLine()).toHaveTextContent("");
	});

	it("a saved view with the same metrics and grouping keeps the notice", async () => {
		answerStatsAnd(async () => csvResponse(FILE));
		answerSavedViews([
			{
				id: "v1",
				name: "Same",
				groupBy: ["day", "event", "adapter"],
				metrics: ["count", "wins", "cpmAvg"],
			},
		]);
		renderPage();
		await shown();
		fireEvent.click(csvButton());
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.done),
		);

		await loadView("Same");
		expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.done);
	});

	it("an export pressed with other metrics keeps its file but not its notice; metrics back before it ends, the notice shows", async () => {
		const first = heldResponse();
		const second = heldResponse();
		const answers = [first, second];
		answerStatsAnd(() => answers.shift()?.promise ?? Promise.reject());
		renderPage();
		await shown();

		fireEvent.click(csvButton());
		const [pressed] = await exportSent(1);
		fireEvent.click(tile(/^Wins/));
		expect(noticeLine()).toHaveTextContent("");
		await first.send(csvResponse(FILE, { "X-Row-Limit-Reached": "true" }));
		await waitFor(() => expect(download.clicked).toHaveLength(1));
		expect(download.clicked[0].download).toBe(
			`stats_${pressed.get("from")}_${pressed.get("to")}.csv`,
		);
		await waitFor(() => expect(csvButton()).not.toHaveAttribute("aria-busy"));
		expect(noticeLine()).toHaveTextContent("");

		// Hidden and shown again while it runs: the file is of the metrics on screen again
		fireEvent.click(csvButton());
		await exportSent(2);
		fireEvent.click(tile(/^Events/));
		fireEvent.click(tile(/^Events/));
		await second.send(csvResponse(FILE));
		await waitFor(() =>
			expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.done),
		);
	});

	it("a copy that ends under other metrics says nothing", async () => {
		answerStatsAnd(async () => csvResponse(FILE));
		let copied: () => void = () => {};
		const writeText = vi.fn(
			(_text: string) =>
				new Promise<void>((resolve) => {
					copied = resolve;
				}),
		);
		vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
		renderPage();
		await shown();

		fireEvent.click(
			screen.getByRole("button", { name: "Copy CSV to clipboard" }),
		);
		expect(writeText).toHaveBeenCalledTimes(1);
		fireEvent.click(tile(/^Wins/));
		await act(async () => copied());
		expect(noticeLine()).toHaveTextContent("");
	});
});
