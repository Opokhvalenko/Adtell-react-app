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
import { OFFLINE_TEXT } from "@/components/wakeUpText";
import { useAuth } from "@/store/auth";
import { isDayRequest, statsAnswerFor } from "@/test/statsAnswer";
import { STATS_ERROR_TEXT } from "./api";
import { CHART_TEXT } from "./components/chartText";
import { RETENTION_TEXT } from "./components/DatesChoice";
import { FILTER_TEXT } from "./components/filterText";
import { TABLE_TEXT } from "./components/tableText";
import { TILE_TEXT } from "./components/tileText";
import StatsPage from "./StatsPage";
import type { StatRow } from "./types";
import { addDays, utcToday } from "./utils/dates";

// Recharts draws nothing without a real size: the bars themselves are checked in the browser (e2e)
vi.mock("./components/DayBars", () => ({ DayBars: () => null }));

const HTTP_BAD_REQUEST = 400;
const AFTER_DEBOUNCE = { timeout: 3000 };
const today = utcToday();
const yesterday = addDays(today, -1);

const mockFetch = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
const TABLE_ROWS: StatRow[] = [
	{
		day: today,
		event: "bidWon",
		adapter: "adtell",
		count: 3,
		wins: 3,
		cpmAvg: 2,
	},
];
const DAYS: StatRow[] = [
	{ day: yesterday, count: 1200, wins: 4, cpmAvg: 2.6 },
	{ day: today, count: 30, wins: 0, cpmAvg: null },
];

let answerDays: (url: URL) => Promise<Response>;
const urls = () =>
	mockFetch.mock.calls.map(([input]) => new URL(String(input), "http://x"));
const dayRequests = () => urls().filter((url) => isDayRequest(url));

const chart = () => screen.getByRole("region", { name: CHART_TEXT.title });
const dayTexts = () =>
	within(chart())
		.queryAllByRole("listitem")
		.map((li) => li.textContent);

function openPage(path = "/stats"): void {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<MemoryRouter initialEntries={[path]}>
				<StatsPage />
			</MemoryRouter>
		</QueryClientProvider>,
	);
}
const tableShown = () => screen.findByRole("cell", { name: "Bid won" });
function pickRange(name: string): void {
	fireEvent.click(screen.getByRole("button", { name: /Dates \(UTC\)/ }));
	fireEvent.click(screen.getByRole("button", { name }));
}

describe("StatsPage chart", () => {
	beforeEach(() => {
		useAuth.setState({ userId: null });
		answerDays = async () => json(DAYS);
		mockFetch.mockReset();
		mockFetch.mockImplementation(async (input) => {
			const url = new URL(String(input), "http://x");
			if (isDayRequest(url)) return answerDays(url);
			return json(statsAnswerFor(String(input), TABLE_ROWS));
		});
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => vi.unstubAllGlobals());

	it("says the numbers of every day, with today named as incomplete", async () => {
		openPage();
		await waitFor(() => expect(dayTexts()).toHaveLength(3));
		const [quiet, full, now] = dayTexts();
		expect(quiet).toContain("Events 0, Wins 0, eCPM, USD —");
		expect(full).toContain("Events 1,200, Wins 4, eCPM, USD 2.60");
		expect(full).not.toContain("not over yet");
		expect(now).toMatch(/^\d{1,2} \w{3} \d{4}, not over yet: /);
		expect(screen.getByText(/^\d{1,2} \w{3} is not over yet$/)).toBeVisible();
		expect(now).toContain("Events 30, Wins 0, eCPM, USD —");
	});

	it("asks by day for all metrics; Group by and Columns do not ask again", async () => {
		openPage();
		await waitFor(() => expect(dayTexts()).toHaveLength(3));
		const [asked] = dayRequests();
		// By event too: the auctions are counted from the same rows
		expect(asked.searchParams.get("groupBy")).toBe("day,event");
		expect(asked.searchParams.get("limit")).toBe("1000");
		expect(asked.searchParams.get("metrics")).toBe("count,wins,cpmAvg");

		fireEvent.click(
			screen.getByRole("button", { name: /^Wins/, pressed: true }),
		);
		const group = screen.getByRole("group", { name: "Group by" });
		fireEvent.click(within(group).getByRole("button", { name: "Day" }));
		await waitFor(
			() =>
				expect(urls().at(-1)?.searchParams.get("groupBy")).toBe(
					"event,adapter",
				),
			AFTER_DEBOUNCE,
		);
		expect(dayRequests()).toHaveLength(1);
		expect(dayTexts()).toHaveLength(3);
	});

	it("follows the filters, and keeps the old bars until the new ones come", async () => {
		openPage();
		await waitFor(() => expect(dayTexts()).toHaveLength(3));
		let release: (r: Response) => void = () => {};
		answerDays = () => new Promise((resolve) => (release = resolve));
		fireEvent.change(
			screen.getByRole("combobox", { name: FILTER_TEXT.adapter }),
			{
				target: { value: "adtell" },
			},
		);
		await waitFor(() => expect(dayRequests()).toHaveLength(2), AFTER_DEBOUNCE);
		expect(dayRequests()[1].searchParams.get("adapter")).toBe("adtell");
		expect(chart()).toHaveAttribute("aria-busy", "true");
		expect(dayTexts()[1]).toContain("Events 1,200");

		release(json([{ day: yesterday, count: 7, wins: 1, cpmAvg: 1 }]));
		await waitFor(() => expect(dayTexts()[1]).toContain("Events 7"));
		expect(chart()).not.toHaveAttribute("aria-busy");
	});

	it("a failed chart keeps the table, and Try again keeps its focus, then gives it to the title", async () => {
		answerDays = async () => json({}, HTTP_BAD_REQUEST);
		openPage();
		expect(await tableShown()).toBeVisible();
		expect(
			await within(chart()).findByText(STATS_ERROR_TEXT.range),
		).toBeVisible();
		expect(screen.queryByText(TABLE_TEXT.empty)).toBeNull();

		let release: (r: Response) => void = () => {};
		answerDays = () => new Promise((resolve) => (release = resolve));
		const again = within(chart()).getByRole("button", { name: "Try again" });
		again.focus();
		fireEvent.click(again);
		expect(
			await within(chart()).findByText(LOAD_ERROR_TEXT.retrying),
		).toBeVisible();
		expect(again).toHaveFocus();
		expect(again).toHaveAttribute("aria-disabled", "true");
		// A second press changes nothing
		fireEvent.click(again);
		expect(within(chart()).getByText(LOAD_ERROR_TEXT.retrying)).toBeVisible();
		expect(again).toHaveFocus();
		release(json(DAYS));
		await waitFor(() => expect(dayTexts()).toHaveLength(3));
		expect(dayRequests()).toHaveLength(2);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: CHART_TEXT.title }),
			).toHaveFocus(),
		);
	});

	it("a retry while offline says so and goes on when the network is back", async () => {
		answerDays = async () => json({}, HTTP_BAD_REQUEST);
		openPage();
		await within(chart()).findByText(STATS_ERROR_TEXT.range);
		answerDays = async () => json(DAYS);
		try {
			act(() => onlineManager.setOnline(false));
			fireEvent.click(
				within(chart()).getByRole("button", { name: LOAD_ERROR_TEXT.retry }),
			);
			expect(await within(chart()).findByText(OFFLINE_TEXT)).toBeVisible();
		} finally {
			act(() => onlineManager.setOnline(true));
		}
		await waitFor(() => expect(dayTexts()).toHaveLength(3));
	});

	it("bars from before an error do not come back while other filters load", async () => {
		openPage();
		await waitFor(() => expect(dayTexts()).toHaveLength(3));
		answerDays = async () => json({}, HTTP_BAD_REQUEST);
		pickRange("Today");
		await within(chart()).findByText(STATS_ERROR_TEXT.range);
		answerDays = () => new Promise(() => {});
		pickRange("Yesterday");
		expect(await within(chart()).findByText(CHART_TEXT.loading)).toBeVisible();
		expect(dayTexts()).toEqual([]);
	});

	it("a retry belongs to its own dates: new ones show their own loading and their own error", async () => {
		answerDays = async () => json({}, HTTP_BAD_REQUEST);
		openPage();
		await within(chart()).findByText(STATS_ERROR_TEXT.range);
		// The retry never ends
		answerDays = () => new Promise(() => {});
		fireEvent.click(within(chart()).getByRole("button", { name: "Try again" }));
		await within(chart()).findByText(LOAD_ERROR_TEXT.retrying);

		let answer: (r: Response) => void = () => {};
		answerDays = () => new Promise((resolve) => (answer = resolve));
		pickRange("Today");
		expect(await within(chart()).findByText(CHART_TEXT.loading)).toBeVisible();
		expect(within(chart()).queryByText(LOAD_ERROR_TEXT.retrying)).toBeNull();
		await waitFor(() => expect(dayRequests()).toHaveLength(3));
		answer(json({}, HTTP_BAD_REQUEST));
		expect(
			await within(chart()).findByText(STATS_ERROR_TEXT.range),
		).toBeVisible();
		expect(
			within(chart()).getByRole("button", { name: "Try again" }),
		).not.toHaveAttribute("aria-disabled");
	});

	it("«No events» of the earlier dates does not stand for the new ones", async () => {
		answerDays = async () => json([]);
		openPage();
		await within(chart()).findByText(CHART_TEXT.empty);
		answerDays = () => new Promise(() => {});
		pickRange("Last 7 days");
		expect(await within(chart()).findByText(CHART_TEXT.loading)).toBeVisible();
		expect(within(chart()).queryByText(CHART_TEXT.empty)).toBeNull();
	});

	it("an expired session offers Sign in, not Try again", async () => {
		answerDays = async () => json({}, 401);
		openPage();
		expect(
			await within(chart()).findByText(STATS_ERROR_TEXT.session),
		).toBeVisible();
		expect(
			within(chart()).getByRole("button", { name: "Sign in" }),
		).toBeVisible();
		expect(
			within(chart()).queryByRole("button", { name: "Try again" }),
		).toBeNull();
	});

	it("says loading, then that the range has no events", async () => {
		let release: (r: Response) => void = () => {};
		answerDays = () => new Promise((resolve) => (release = resolve));
		openPage();
		expect(within(chart()).getByText(CHART_TEXT.loading)).toBeVisible();
		await waitFor(() => expect(dayRequests()).toHaveLength(1));
		release(json([]));
		expect(await within(chart()).findByText(CHART_TEXT.empty)).toBeVisible();
		expect(screen.queryByText(RETENTION_TEXT.deleted)).toBeNull();
	});
});

describe("StatsPage with every date already deleted", () => {
	beforeEach(() => {
		useAuth.setState({ userId: null });
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-29T10:00:00Z"));
		mockFetch.mockReset();
		mockFetch.mockImplementation(async (input) => {
			const url = new URL(String(input), "http://x");
			return json(isDayRequest(url) ? [] : statsAnswerFor(String(input), []));
		});
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("a link to last month: the chart and the table say the events are deleted, not that there were none", async () => {
		openPage("/stats?from=2026-11-01&to=2026-11-30");
		await waitFor(() =>
			expect(screen.getAllByText(RETENTION_TEXT.deleted)).toHaveLength(2),
		);
		expect(within(chart()).getByText(RETENTION_TEXT.deleted)).toBeVisible();
		expect(screen.queryByText(TABLE_TEXT.empty)).toBeNull();
		expect(screen.queryByText(CHART_TEXT.empty)).toBeNull();
		expect(screen.getAllByText(TILE_TEXT.deleted)).toHaveLength(5);
	});
});
