import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANALYTICS_EVENTS, ANALYTICS_STATS } from "@/config/analytics";
import { reportError } from "@/reporting/errors";
import { statsAnswer } from "@/test/statsAnswer";
import {
	daysQuery,
	fetchStats,
	fetchStatsDays,
	STATS_ERROR_TEXT,
	StatsRequestError,
	statsErrorMessage,
	statsFileName,
} from "./api";
import { useDebouncedValue } from "./hooks/useDebouncedValue";
import { shouldRetry } from "./hooks/useStatsQuery";
import type { StatsFilters } from "./types";
import { addDays, utcToday } from "./utils/dates";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const mockFetch = vi.fn();
const json = (status: number, body: unknown) =>
	Promise.resolve(
		new Response(JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json" },
		}),
	);

describe("analytics endpoints", () => {
	it("are the site's own /api, never another origin (the session cookie must be sent)", () => {
		expect(ANALYTICS_EVENTS).toBe("/api/analytics/events");
		expect(ANALYTICS_STATS).toBe("/api/analytics/stats");
	});
});

describe("fetchStats", () => {
	const query = {
		from: "2026-10-26",
		to: "2026-10-28",
		groupBy: "day,event",
		metrics: ["count", "wins"] as const,
		filters: {},
	};

	beforeEach(() => {
		mockFetch.mockReset();
		vi.mocked(reportError).mockReset();
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => vi.unstubAllGlobals());

	it("asks the same-origin stats endpoint with the session cookies", async () => {
		mockFetch.mockReturnValueOnce(
			json(200, statsAnswer([{ day: "2026-10-28", count: 2, wins: 0 }], 3)),
		);
		const answer = await fetchStats(
			{ ...query, metrics: [...query.metrics] },
			3,
		);
		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toBe(
			"/api/analytics/stats?from=2026-10-26&to=2026-10-28&groupBy=day%2Cevent&metrics=count%2Cwins&page=3&pageSize=1000",
		);
		expect(init.credentials).toBe("include");
		expect(answer).toEqual({
			from: "2026-10-26",
			to: "2026-10-28",
			rows: [],
			totalRows: 1,
			totals: { count: 2, bids: 0, wins: 0, cpmAvg: null },
			groupBy: "day,event",
			filters: query.filters,
			block: 3,
		});
	});

	it("sends only the filters that are set, 0 too", async () => {
		const asked = async (filters: StatsFilters) => {
			mockFetch.mockReturnValueOnce(json(200, statsAnswer([])));
			await fetchStats({ ...query, metrics: [], filters }, 1);
			const [url] = mockFetch.mock.calls.at(-1) ?? [];
			return [...new URL(String(url), "http://x").searchParams].slice(3, -2);
		};
		expect(
			await asked({ event: undefined, cpmMin: 0, cpmMax: undefined }),
		).toEqual([["cpmMin", "0"]]);
		const creativeId = `&page=9#${"ї".repeat(120)}`;
		expect(
			await asked({
				event: "bidWon",
				adapter: "adtell",
				creativeId,
				cpmMin: 2.6,
				cpmMax: 2.6,
			}),
		).toEqual([
			["event", "bidWon"],
			["adapter", "adtell"],
			["creativeId", creativeId],
			["cpmMin", "2.6"],
			["cpmMax", "2.6"],
		]);
	});

	it("a server error is an error, not local data passed off as statistics", async () => {
		mockFetch.mockReturnValueOnce(
			json(500, { error: "Internal Server Error" }),
		);
		await expect(
			fetchStats({ ...query, metrics: [...query.metrics] }, 1),
		).rejects.toEqual(new StatsRequestError(500));
	});

	it("an empty result stays empty", async () => {
		mockFetch.mockReturnValueOnce(json(200, statsAnswer([])));
		expect(await fetchStats({ ...query, metrics: [] }, 1)).toMatchObject({
			rows: [],
			totalRows: 0,
		});
	});

	const ROW = { day: "2026-10-28", count: 2, wins: 0 };
	const OK = statsAnswer([ROW]);

	it.each([
		["an object", {}],
		["null", null],
		["the old array of rows", [ROW]],
		["rows that are not a list", { ...OK, rows: {} }],
		["a number row", { ...OK, rows: [1] }],
		["a null row", { ...OK, rows: [null] }],
		["a count as text", { ...OK, rows: [{ ...ROW, count: "2" }] }],
		["a cpmAvg as text", { ...OK, rows: [{ ...ROW, cpmAvg: "1.2" }] }],
		["bids as text", { ...OK, rows: [{ ...ROW, bids: "2" }] }],
		["bids as null", { ...OK, rows: [{ ...ROW, bids: null }] }],
		["a total of bids as text", { ...OK, totals: { ...OK.totals, bids: "2" } }],
		["a day as a number", { ...OK, rows: [{ ...ROW, day: 20261220 }] }],
		["an event as an object", { ...OK, rows: [{ ...ROW, event: {} }] }],
		["an hour as a number", { ...OK, rows: [{ ...ROW, hour: 12 }] }],
		["a creative as a number", { ...OK, rows: [{ ...ROW, creativeId: 1 }] }],
		["a cpm as text", { ...OK, rows: [{ ...ROW, cpm: "2.6" }] }],
		["a row of other keys", { ...OK, rows: [{ foo: 1 }] }],
		["an empty row", { ...OK, rows: [{}] }],
		["a row without a requested metric", { ...OK, rows: [{ count: 2 }] }],
		["no row count", { ...OK, totalRows: undefined }],
		["a negative row count", { ...OK, totalRows: -1 }],
		["a broken row count", { ...OK, totalRows: 1.5 }],
		["no totals", { ...OK, totals: undefined }],
		["totals without a requested metric", { ...OK, totals: { count: 2 } }],
		["totals as text", { ...OK, totals: { count: "2", wins: 0 } }],
	])("%s is an error, never an empty period", async (_case, body) => {
		mockFetch.mockReturnValueOnce(json(200, body));
		await expect(
			fetchStats({ ...query, metrics: [...query.metrics] }, 1),
		).rejects.toEqual(new StatsRequestError(0));
		expect(reportError).toHaveBeenCalledTimes(1);
		expect(statsErrorMessage(new StatsRequestError(0))).toBe(
			STATS_ERROR_TEXT.unavailable,
		);
	});

	it("invalid JSON is the same error", async () => {
		mockFetch.mockReturnValueOnce(
			Promise.resolve(new Response("{", { status: 200 })),
		);
		await expect(
			fetchStats({ ...query, metrics: [...query.metrics] }, 1),
		).rejects.toEqual(new StatsRequestError(0));
	});

	it("keeps an empty group cell (an event with no bidder), a null cpmAvg and ignores extra keys", async () => {
		const rows = [
			{
				event: "bidWon",
				adapter: null,
				count: 1,
				wins: 0,
				cpmAvg: null,
				extra: "x",
			},
			// The backend may leave out a group key the event lacks: the cell is then empty
			{ event: "bidWon", count: 1, wins: 1 },
			{ creativeId: "", cpm: 0, count: 1, wins: 0 },
			{ hour: "2026-12-21T12:00Z", cpm: 2.6, count: 1, wins: 0 },
		];
		mockFetch.mockReturnValueOnce(json(200, statsAnswer(rows)));
		await expect(
			fetchStats({ ...query, metrics: [...query.metrics] }, 1),
		).resolves.toMatchObject({ rows });
		expect(reportError).not.toHaveBeenCalled();
	});
});

describe("fetchStatsDays", () => {
	const query = daysQuery({
		from: "2026-10-26",
		to: "2026-10-28",
		filters: { adapter: "adtell", cpmMin: 0 },
	});
	const day = { day: "2026-10-27", count: 3, wins: 0, cpmAvg: null };

	beforeEach(() => {
		mockFetch.mockReset();
		vi.mocked(reportError).mockReset();
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => vi.unstubAllGlobals());

	it("asks by day and event with the filters, without a page, and keeps what it asked for", async () => {
		mockFetch.mockReturnValueOnce(json(200, [day]));
		await expect(fetchStatsDays(query)).resolves.toEqual({
			from: "2026-10-26",
			to: "2026-10-28",
			filters: { adapter: "adtell", cpmMin: 0 },
			rows: [day],
			isComplete: true,
		});
		expect(String(mockFetch.mock.calls[0][0])).toBe(
			"/api/analytics/stats?from=2026-10-26&to=2026-10-28&groupBy=day%2Cevent&metrics=count%2Cwins%2CcpmAvg&adapter=adtell&cpmMin=0&limit=1000",
		);
	});

	it.each([
		["a page instead of a list", statsAnswer([day])],
		["a row with a text count", [day, { ...day, count: "3" }]],
		["a row without a metric", [{ day: "2026-10-27", count: 3 }]],
	])("%s is an error, reported once", async (_, body) => {
		mockFetch.mockReturnValueOnce(json(200, body));
		await expect(fetchStatsDays(query)).rejects.toEqual(
			new StatsRequestError(0),
		);
		expect(reportError).toHaveBeenCalledOnce();
	});

	it.each([
		[999, true],
		[1000, false],
	])("%i rows: complete is %s", async (count, isComplete) => {
		mockFetch.mockReturnValueOnce(json(200, Array(count).fill(day)));
		await expect(fetchStatsDays(query)).resolves.toMatchObject({ isComplete });
	});

	it("a server error keeps its status", async () => {
		mockFetch.mockReturnValueOnce(json(429, {}));
		await expect(fetchStatsDays(query)).rejects.toEqual(
			new StatsRequestError(429),
		);
	});
});

describe("statsFileName", () => {
	it("is stats_<from>_<to>.csv from the pressed dates", () => {
		expect(statsFileName({ from: "2026-12-10", to: "2026-12-14" })).toBe(
			"stats_2026-12-10_2026-12-14.csv",
		);
	});
});

describe("statsErrorMessage", () => {
	it("maps statuses to fixed texts and never shows the server's message", () => {
		expect(statsErrorMessage(new StatsRequestError(401))).toBe(
			STATS_ERROR_TEXT.session,
		);
		expect(statsErrorMessage(new StatsRequestError(400))).toBe(
			STATS_ERROR_TEXT.range,
		);
		expect(statsErrorMessage(new StatsRequestError(429))).toBe(
			STATS_ERROR_TEXT.busy,
		);
		expect(statsErrorMessage(new StatsRequestError(500))).toBe(
			STATS_ERROR_TEXT.unavailable,
		);
		expect(
			statsErrorMessage(new Error("getaddrinfo ENOTFOUND db.internal")),
		).toBe(STATS_ERROR_TEXT.unavailable);
	});
});

describe("UTC days", () => {
	it("follows the UTC day, not the browser's local day (as the server groups)", () => {
		// UTC+14: here the local date is already the next day for most of the UTC day
		const original = process.env.TZ;
		process.env.TZ = "Pacific/Kiritimati";
		try {
			expect(utcToday(new Date("2026-10-27T21:30:00Z"))).toBe("2026-10-27");
		} finally {
			process.env.TZ = original;
		}
	});

	it("moves across month and year boundaries", () => {
		expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
		expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
	});
});

describe("useDebouncedValue", () => {
	afterEach(() => vi.useRealTimers());

	it("passes on only the value typing stopped at", () => {
		vi.useFakeTimers();
		const { result, rerender } = renderHook(
			({ value }) => useDebouncedValue(value, 400),
			{ initialProps: { value: "d" } },
		);
		rerender({ value: "da" });
		rerender({ value: "day" });
		act(() => vi.advanceTimersByTime(399));
		expect(result.current).toBe("d");
		act(() => vi.advanceTimersByTime(1));
		expect(result.current).toBe("day");
	});
});

describe("stats retries", () => {
	it("does not retry a client error (bad range, expired session)", () => {
		expect(shouldRetry(0, new StatsRequestError(400))).toBe(false);
		expect(shouldRetry(0, new StatsRequestError(401))).toBe(false);
	});

	it("does not retry an answer of the wrong shape: the same shape comes back", () => {
		expect(shouldRetry(0, new StatsRequestError(0))).toBe(false);
	});

	it("retries a server or network error a limited number of times", () => {
		expect(shouldRetry(0, new StatsRequestError(503))).toBe(true);
		expect(shouldRetry(0, new TypeError("Failed to fetch"))).toBe(true);
		expect(shouldRetry(2, new StatsRequestError(503))).toBe(false);
	});
});
