import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTask, readBlob, stubDownload } from "@/test/stubDownload";
import { STATS_ERROR_TEXT } from "./api";
import StatsPage from "./StatsPage";
import type { StatRow } from "./types";

const HTTP_OK = 200;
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
		expect(await within(body).findByText("bidWon")).toBeVisible();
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
			expect(await within(tableBody()).findByText("bidWon")).toBeVisible();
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
