import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTask, readBlob, stubDownload } from "@/test/stubDownload";
import { STATS_ERROR_TEXT } from "./api";
import { EXPORT_TEXT } from "./components/Controls";
import StatsPage from "./StatsPage";
import type { StatRow } from "./types";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;

const mockFetch = vi.fn<typeof fetch>();

function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

function renderPage() {
	// The page's own query keeps its retry rule; a 401 is never retried, so no timers are needed
	const client = new QueryClient();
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
		expect(screen.queryByText(/jwt expired/)).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "CSV" })).toBeDisabled();
	});

	it("asks again with Try again after an error and shows the rows", async () => {
		mockFetch
			// A 4xx is not retried by the query, and a 400 is not a session refresh either
			.mockResolvedValueOnce(jsonResponse(HTTP_BAD_REQUEST, {}))
			.mockResolvedValue(
				jsonResponse(HTTP_OK, [
					{ day: "2026-12-08", event: "noBid", count: 1 },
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
			/^\/api\/analytics\/stats\?.*groupBy=day%2Cevent%2Cadapter&metrics=count%2Cwins%2CcpmAvg$/,
		);
	});

	it("downloads the shown rows as a CSV file and frees the URL after the click", async () => {
		const rows: StatRow[] = [
			{
				day: "2026-12-08",
				event: "bidWon",
				adapter: "adtell",
				count: 3,
				wins: 3,
				cpmAvg: 1.5,
			},
		];
		mockFetch.mockResolvedValue(jsonResponse(HTTP_OK, rows));
		const { clicked, createUrl, revokeUrl, restore } =
			stubDownload("blob:stats");
		try {
			renderPage();
			expect(await within(tableBody()).findByText("Bid won")).toBeVisible();
			fireEvent.click(screen.getByRole("button", { name: "CSV" }));

			expect(clicked).toHaveLength(1);
			expect(clicked[0].download).toMatch(
				/^stats_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/,
			);
			expect(clicked[0].href).toBe("blob:stats");
			// Revoked only after the click task: Safari and Firefox may still read the blob
			expect(revokeUrl).not.toHaveBeenCalled();
			await nextTask();
			expect(revokeUrl).toHaveBeenCalledWith("blob:stats");

			const [blob] = createUrl.mock.calls[0];
			expect(blob.type).toBe("text/csv;charset=utf-8");
			expect(await readBlob(blob)).toContain("bidWon");
		} finally {
			restore();
		}
	});
});

/** The query the page sent last, decoded. */
function lastGroupBy(): string | null {
	const [url] = mockFetch.mock.calls[mockFetch.mock.calls.length - 1];
	return new URL(String(url), "http://x").searchParams.get("groupBy");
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

	it("loads an old free-text view in the backend order", async () => {
		localStorage.setItem(
			"stats_views",
			JSON.stringify([
				{ name: "Old", groupBy: "event, day,foo", metrics: ["count"] },
			]),
		);
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		fireEvent.change(screen.getByRole("combobox", { name: "Saved views" }), {
			target: { value: "Old" },
		});
		expect(chip("Day")).toHaveAttribute("aria-pressed", "true");
		expect(chip("Event")).toHaveAttribute("aria-pressed", "true");
		expect(chip("Adapter")).toHaveAttribute("aria-pressed", "false");
		await waitFor(
			() => expect(lastGroupBy()).toBe("day,event"),
			AFTER_DEBOUNCE,
		);
	});

	it("keeps CSV enabled when a view has the grouping already shown", async () => {
		localStorage.setItem(
			"stats_views",
			JSON.stringify([
				{ name: "Same", groupBy: "adapter,event,day", metrics: ["count"] },
			]),
		);
		answerByGrouping();
		renderPage();
		await within(tableBody()).findAllByText("Bid won");
		fireEvent.change(screen.getByRole("combobox", { name: "Saved views" }), {
			target: { value: "Same" },
		});
		expect(screen.getByRole("button", { name: "CSV" })).toBeEnabled();
	});

	it("exports raw names and only the grouped columns", async () => {
		answerByGrouping();
		const { createUrl, restore } = stubDownload("blob:stats");
		try {
			renderPage();
			await within(tableBody()).findAllByText("Bid won");
			fireEvent.click(chip("Day"));
			fireEvent.click(chip("Adapter"));
			await waitFor(
				() => expect(headerNames()[0]).toBe("Event"),
				AFTER_DEBOUNCE,
			);
			await waitFor(
				() => expect(screen.getByRole("button", { name: "CSV" })).toBeEnabled(),
				AFTER_DEBOUNCE,
			);
			fireEvent.click(screen.getByRole("button", { name: "CSV" }));
			const [blob] = createUrl.mock.calls[0];
			const [head, first] = (await readBlob(blob)).split("\n");
			expect(head.startsWith("event,")).toBe(true);
			expect(first.startsWith("bidWon,")).toBe(true);
		} finally {
			restore();
		}
	});
});
