import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANALYTICS_STATS } from "@/config/analytics";
import { useAuth } from "@/store/auth";
import { isDayRequest, statsAnswerFor } from "@/test/statsAnswer";
import { stubDownload } from "@/test/stubDownload";
import { EXPORT_NOTICE } from "./components/exportText";
import { FILTER_TEXT } from "./components/filterText";
import { PAGER_TEXT } from "./components/TablePager";
import { TABLE_TEXT } from "./components/tableText";
import { TILE_TEXT } from "./components/tileText";
import { GROUP_HEADERS } from "./constants/eventNames";
import StatsPage from "./StatsPage";
import type { StatRow } from "./types";
import { CPM_FIELD_LABELS, CPM_FILTER_TEXT } from "./utils/cpmFilter";

const mockFetch = vi.fn<typeof fetch>();
const FILTER_KEYS = ["event", "adapter", "creativeId", "cpmMin", "cpmMax"];
/** Longer than the wait before quick choices are sent. */
const SETTLE_MS = 600;

const rows: StatRow[] = Array.from({ length: 40 }, (_, i) => ({
	day: "2026-12-08",
	event: "bidWon",
	adapter: `row-${i + 1}`,
	count: 1,
	wins: 1,
	cpmAvg: 2.6,
}));

const paramsOf = (path: string) =>
	mockFetch.mock.calls
		.map(([input]) => new URL(String(input), "http://x"))
		.filter((url) => url.pathname === path)
		.map((url) => url.searchParams);
/** The table's requests; the chart asks the same path without a page. */
const rowRequests = () =>
	paramsOf(ANALYTICS_STATS).filter((params) => params.has("pageSize"));
/** The filters of a request, only those it has. */
const filtersOf = (params: URLSearchParams | undefined) =>
	Object.fromEntries(
		[...(params ?? [])].filter(([key]) => FILTER_KEYS.includes(key)),
	);
const lastFilters = () => filtersOf(rowRequests().at(-1));

function choose(label: string, value: string): void {
	fireEvent.change(screen.getByRole("combobox", { name: label }), {
		target: { value },
	});
}
function typeAndLeave(label: string, value: string): void {
	const input = screen.getByRole("textbox", { name: label });
	fireEvent.change(input, { target: { value } });
	fireEvent.blur(input);
}
const textbox = (name: string) => screen.getByRole("textbox", { name });
const csvButton = () => screen.getByRole("button", { name: "CSV" });
/** The next answers wait, the chart's too; the call returned lets them go. */
function holdAnswers(): () => void {
	const answer = mockFetch.getMockImplementation();
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	mockFetch.mockImplementation(async (input, init) => {
		if (String(input).startsWith(ANALYTICS_STATS)) await held;
		return answer?.(input, init) ?? Response.error();
	});
	return release;
}
const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

function renderPage(search = ""): void {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<MemoryRouter initialEntries={[`/stats${search}`]}>
				<StatsPage />
			</MemoryRouter>
		</QueryClientProvider>,
	);
}
async function openPage(): Promise<void> {
	renderPage();
	await screen.findByText("1–25 of 40");
}

describe("StatsPage filters by value", () => {
	beforeEach(() => {
		useAuth.setState({ userId: null });
		mockFetch.mockReset();
		mockFetch.mockImplementation(async (input) => {
			const url = String(input);
			if (isDayRequest(new URL(url, "http://x"))) return Response.json([]);
			const shown = url.includes("creativeId=nothing") ? [] : rows;
			return new Response(JSON.stringify(statsAnswerFor(url, shown)), {
				headers: { "content-type": "application/json" },
			});
		});
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => vi.unstubAllGlobals());

	it("asks for the rows with every filter, once for quick choices, from page 1", async () => {
		await openPage();
		expect(lastFilters()).toEqual({});
		fireEvent.click(screen.getByRole("button", { name: PAGER_TEXT.next }));
		await screen.findByText("26–40 of 40");

		choose(FILTER_TEXT.event, "bidWon");
		choose(FILTER_TEXT.adapter, "adtell");
		typeAndLeave(FILTER_TEXT.creativeId, "a&b=ї");
		typeAndLeave(CPM_FIELD_LABELS.from, "2.6");
		typeAndLeave(CPM_FIELD_LABELS.to, "2.6");
		// The rows on screen are not of these filters yet
		expect(csvButton()).toBeDisabled();
		await waitFor(() => expect(rowRequests()).toHaveLength(2));
		expect(lastFilters()).toEqual({
			event: "bidWon",
			adapter: "adtell",
			creativeId: "a&b=ї",
			cpmMin: "2.6",
			cpmMax: "2.6",
		});
		await screen.findByText("1–25 of 40");
		expect(csvButton()).toBeEnabled();
	});

	it("saves the rows of the filters without a request, and its message goes with them", async () => {
		const download = stubDownload();
		await openPage();
		choose(FILTER_TEXT.adapter, "adtell");
		typeAndLeave(CPM_FIELD_LABELS.from, "0");
		await waitFor(() => expect(rowRequests()).toHaveLength(2));
		await waitFor(() => expect(csvButton()).toBeEnabled());
		fireEvent.click(csvButton());
		await screen.findByText(EXPORT_NOTICE.done);
		expect(download.clicked).toHaveLength(1);
		expect(rowRequests()).toHaveLength(2);
		expect(lastFilters()).toEqual({ adapter: "adtell", cpmMin: "0" });

		// A message about the previous filters does not stay under new ones
		choose(FILTER_TEXT.adapter, "");
		expect(screen.queryByText(EXPORT_NOTICE.done)).toBeNull();
		download.restore();
	});

	it("a wrong CPM sends nothing and keeps the rows", async () => {
		await openPage();
		typeAndLeave(CPM_FIELD_LABELS.from, "3");
		await waitFor(() => expect(rowRequests()).toHaveLength(2));
		typeAndLeave(CPM_FIELD_LABELS.to, "2");
		expect(screen.getByText(CPM_FILTER_TEXT.fromAboveTo)).toBeVisible();
		await settle();
		expect(rowRequests()).toHaveLength(2);
		expect(screen.getByText("1–25 of 40")).toBeVisible();
	});

	it("leaving a field without a change asks for nothing", async () => {
		await openPage();
		typeAndLeave(FILTER_TEXT.creativeId, "  ");
		typeAndLeave(CPM_FIELD_LABELS.from, "");
		await settle();
		expect(rowRequests()).toHaveLength(1);
		expect(csvButton()).toBeEnabled();
	});

	it("no matching rows: the table, cards and chart say why; the table resets the filters", async () => {
		await openPage();
		typeAndLeave(FILTER_TEXT.creativeId, "nothing");
		const table = screen.getByRole("region", { name: TABLE_TEXT.frame });
		expect(
			await within(table).findByText(FILTER_TEXT.noMatch, { exact: false }),
		).toBeVisible();
		expect(screen.queryByText(TABLE_TEXT.empty)).toBeNull();
		// The table and the chart say it in full, the five cards in short
		await waitFor(() =>
			expect(screen.getAllByText(FILTER_TEXT.noMatch)).toHaveLength(2),
		);
		expect(screen.getAllByText(TILE_TEXT.noMatch)).toHaveLength(5);
		const cards = screen.getByRole("list", { name: TILE_TEXT.list });
		expect(within(cards).getByText("Wins").parentElement).toHaveTextContent(
			/^Wins0/,
		);

		// A wrong price typed meanwhile is not in the view, and goes too
		typeAndLeave(CPM_FIELD_LABELS.from, "abc");
		fireEvent.click(
			within(table).getByRole("button", { name: FILTER_TEXT.reset }),
		);
		expect(textbox(FILTER_TEXT.creativeId)).toHaveValue("");
		expect(textbox(CPM_FIELD_LABELS.from)).toHaveValue("");
		expect(textbox(CPM_FIELD_LABELS.from)).toBeValid();
		expect(
			screen.getByRole("combobox", { name: FILTER_TEXT.event }),
		).toHaveFocus();
		await screen.findByText("1–25 of 40");
	});

	it("until the rows without filters come, the empty answer keeps its true words", async () => {
		renderPage("?creativeId=nothing");
		await waitFor(() =>
			expect(screen.getAllByText(FILTER_TEXT.noMatch)).toHaveLength(2),
		);
		const release = holdAnswers();
		typeAndLeave(FILTER_TEXT.creativeId, "");
		await waitFor(() => expect(rowRequests()).toHaveLength(2));
		expect(screen.queryByText(TABLE_TEXT.empty)).toBeNull();
		expect(screen.queryByText(TILE_TEXT.noEvents)).toBeNull();
		release();
		await screen.findByText("1–25 of 40");
	});

	it("the columns follow the grouping of the rows on screen, not the one on its way", async () => {
		await openPage();
		const release = holdAnswers();
		const hourColumn = () =>
			screen.queryByRole("columnheader", { name: GROUP_HEADERS.hour });
		fireEvent.click(screen.getByRole("button", { name: "Hour" }));
		await waitFor(() => expect(rowRequests()).toHaveLength(2));
		expect(hourColumn()).toBeNull();
		release();
		await waitFor(() => expect(hourColumn()).toBeVisible());
	});
});
