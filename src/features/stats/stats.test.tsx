import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ANALYTICS_EVENTS,
	ANALYTICS_STATS,
	ANALYTICS_STATS_EXPORT,
} from "@/config/analytics";
import { reportError } from "@/reporting/errors";
import { statsAnswer } from "@/test/statsAnswer";
import { BOM, csvBytes, csvResponse, readBytes } from "@/test/stubDownload";
import {
	daysQuery,
	EXPORT_TIMEOUT_MS,
	fetchStats,
	fetchStatsDays,
	fetchStatsExport,
	STATS_ERROR_TEXT,
	StatsRequestError,
	statsErrorMessage,
	statsFileName,
} from "./api";
import { useDebouncedValue } from "./hooks/useDebouncedValue";
import { shouldRetry } from "./hooks/useStatsQuery";
import type { StatsFilters } from "./types";
import { rowsToCsv } from "./utils/csv";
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
		expect(ANALYTICS_STATS_EXPORT).toBe("/api/analytics/stats/export");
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
			rows: [],
			totalRows: 1,
			totals: { count: 2, wins: 0, cpmAvg: null },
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

	it("asks by day with every metric and the filters, without a page, and keeps the range", async () => {
		mockFetch.mockReturnValueOnce(json(200, [day]));
		await expect(fetchStatsDays(query)).resolves.toEqual({
			from: "2026-10-26",
			to: "2026-10-28",
			rows: [day],
		});
		expect(String(mockFetch.mock.calls[0][0])).toBe(
			"/api/analytics/stats?from=2026-10-26&to=2026-10-28&groupBy=day&metrics=count%2Cwins%2CcpmAvg&adapter=adtell&cpmMin=0",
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

	it("a server error keeps its status", async () => {
		mockFetch.mockReturnValueOnce(json(429, {}));
		await expect(fetchStatsDays(query)).rejects.toEqual(
			new StatsRequestError(429),
		);
	});
});

describe("fetchStatsExport", () => {
	const query = {
		from: "2026-12-10",
		to: "2026-12-14",
		groupBy: "day,adapter",
		metrics: ["count", "cpmAvg"] as ("count" | "cpmAvg")[],
		filters: { adapter: "adtell", cpmMax: 2.6 },
	};
	const PARAMS =
		"from=2026-12-10&to=2026-12-14&groupBy=day%2Cadapter&metrics=count%2CcpmAvg&adapter=adtell&cpmMax=2.6";
	const BYTES = csvBytes([
		"day,adapter,count,cpmAvg",
		"2026-12-14,адаптер🙂,3,1.25",
		'2026-12-14,\'=HYPERLINK(""x""),1,0.5',
	]);

	beforeEach(() => {
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("asks the export route with the same filters as /stats; only paging and the limit differ", async () => {
		mockFetch
			.mockResolvedValueOnce(json(200, statsAnswer([])))
			.mockResolvedValueOnce(csvResponse(BYTES));
		await fetchStats(query, 1);
		await fetchStatsExport(query);
		const [statsUrl, exportUrl] = mockFetch.mock.calls.map(([url]) => url);
		expect(statsUrl).toBe(
			`/api/analytics/stats?${PARAMS}&page=1&pageSize=1000`,
		);
		expect(exportUrl).toBe(`/api/analytics/stats/export?${PARAMS}&limit=1000`);
		expect(mockFetch.mock.calls[1][1].credentials).toBe("include");
	});

	it("leaves metrics out when none is given (the page never exports that)", async () => {
		mockFetch.mockResolvedValueOnce(csvResponse(BYTES));
		await fetchStatsExport({ ...query, metrics: [], filters: {} });
		expect(mockFetch.mock.calls[0][0]).toBe(
			"/api/analytics/stats/export?from=2026-12-10&to=2026-12-14&groupBy=day%2Cadapter&limit=1000",
		);
	});

	it("keeps the file byte for byte: BOM, Cyrillic, emoji, neutralised formula", async () => {
		mockFetch.mockResolvedValueOnce(csvResponse(BYTES));
		const { blob, rowLimitReached } = await fetchStatsExport(query);
		const bytes = await readBytes(blob);
		expect([...bytes.slice(0, BOM.length)]).toEqual([...BOM]);
		expect(bytes).toEqual(BYTES);
		expect(rowLimitReached).toBe(false);
	});

	it.each([
		["true", true],
		["TRUE", true],
		["True", true],
		["false", false],
		["yes", false],
		["1", false],
		["truex", false],
	])(
		"X-Row-Limit-Reached %j → there may be more: %s",
		async (value, expected) => {
			mockFetch.mockResolvedValueOnce(
				csvResponse(BYTES, { "X-Row-Limit-Reached": value }),
			);
			expect((await fetchStatsExport(query)).rowLimitReached).toBe(expected);
		},
	);

	it("a missing row-limit header is not a cut file", async () => {
		mockFetch.mockResolvedValueOnce(csvResponse(BYTES));
		expect((await fetchStatsExport(query)).rowLimitReached).toBe(false);
	});

	it("accepts a CSV type in any case and with other params", async () => {
		mockFetch.mockResolvedValueOnce(
			csvResponse(BYTES, { "content-type": "Text/CSV;charset=UTF-8" }),
		);
		await expect(fetchStatsExport(query)).resolves.toMatchObject({
			rowLimitReached: false,
		});
	});

	it.each([
		["an HTML page (SPA fallback)", "text/html; charset=utf-8"],
		["JSON", "application/json"],
		["no type", ""],
	])(
		"an OK answer that is %s is a failure, not a saved file",
		async (_, type) => {
			const res = csvResponse(BYTES, { "content-type": type });
			if (!type) res.headers.delete("content-type");
			mockFetch.mockResolvedValueOnce(res);
			await expect(fetchStatsExport(query)).rejects.toEqual(
				new StatsRequestError(0),
			);
		},
	);

	it.each([400, 429, 503])("a %i carries its status", async (status) => {
		mockFetch.mockResolvedValueOnce(json(status, { error: "x" }));
		await expect(fetchStatsExport(query)).rejects.toEqual(
			new StatsRequestError(status),
		);
	});

	it("401 → one session refresh → the export again → the file", async () => {
		mockFetch
			.mockResolvedValueOnce(json(401, {}))
			.mockResolvedValueOnce(json(200, {}))
			.mockResolvedValueOnce(csvResponse(BYTES));
		const { blob } = await fetchStatsExport(query);
		expect(await readBytes(blob)).toEqual(BYTES);
		expect(mockFetch.mock.calls.map(([url]) => url)).toEqual([
			`/api/analytics/stats/export?${PARAMS}&limit=1000`,
			"/api/auth/refresh",
			`/api/analytics/stats/export?${PARAMS}&limit=1000`,
		]);
	});

	it("401 after the one refresh is a 401", async () => {
		mockFetch
			.mockResolvedValueOnce(json(401, {}))
			.mockResolvedValueOnce(json(401, {}));
		await expect(fetchStatsExport(query)).rejects.toEqual(
			new StatsRequestError(401),
		);
	});

	it("gives up after EXPORT_TIMEOUT_MS: the request is aborted and rejects", async () => {
		// The limit runs over the whole `apiFetch`, a session refresh included; the shared refresh
		// itself is not cut short (other callers may wait on it), see the next tests
		vi.useFakeTimers();
		try {
			mockFetch.mockImplementationOnce(
				(_url: string, init: RequestInit) =>
					new Promise((_, reject) => {
						init.signal?.addEventListener("abort", () =>
							reject(init.signal?.reason),
						);
					}),
			);
			const pending = fetchStatsExport(query).catch((e: unknown) => e);
			await vi.advanceTimersByTimeAsync(EXPORT_TIMEOUT_MS - 1);
			expect(await Promise.race([pending, "still waiting"])).toBe(
				"still waiting",
			);
			await vi.advanceTimersByTimeAsync(1);
			const error = await pending;
			expect(error).toMatchObject({ name: "TimeoutError" });
			expect(statsErrorMessage(error)).toBe(STATS_ERROR_TEXT.unavailable);
		} finally {
			vi.useRealTimers();
		}
	});

	it("the limit covers reading the body too", async () => {
		vi.useFakeTimers();
		try {
			mockFetch.mockImplementationOnce((_url: string, init: RequestInit) => {
				const res = new Response("", {
					headers: { "content-type": "text/csv; charset=utf-8" },
				});
				// Headers came, the body stalls until the request is aborted
				res.blob = () =>
					new Promise<Blob>((_, reject) => {
						init.signal?.addEventListener("abort", () =>
							reject(init.signal?.reason),
						);
					});
				return Promise.resolve(res);
			});
			const pending = fetchStatsExport(query).catch((e: unknown) => e);
			await vi.advanceTimersByTimeAsync(EXPORT_TIMEOUT_MS);
			expect(await pending).toMatchObject({ name: "TimeoutError" });
		} finally {
			vi.useRealTimers();
		}
	});

	it("leaves no timer behind once the file is read", async () => {
		vi.useFakeTimers();
		try {
			mockFetch.mockResolvedValueOnce(csvResponse(BYTES));
			await fetchStatsExport(query);
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});

	it.each([
		["a 500", () => mockFetch.mockResolvedValueOnce(json(500, {}))],
		[
			"a network failure",
			() => mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch")),
		],
	])("leaves no timer behind after %s", async (_, answer) => {
		vi.useFakeTimers();
		try {
			answer();
			await fetchStatsExport(query).catch(() => undefined);
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});

	it("a timeout during the session refresh fails; the retry never leaves", async () => {
		vi.useFakeTimers();
		let refreshed: (r: Response) => void = () => {};
		try {
			mockFetch
				.mockResolvedValueOnce(json(401, {}))
				.mockReturnValueOnce(
					new Promise<Response>((resolve) => {
						refreshed = resolve;
					}),
				)
				// As a browser does: an already aborted signal rejects before anything is sent
				.mockImplementationOnce((_url: string, init: RequestInit) =>
					init.signal?.aborted
						? Promise.reject(init.signal.reason)
						: Promise.resolve(csvResponse(BYTES)),
				);
			const pending = fetchStatsExport(query).catch((e: unknown) => e);
			await vi.advanceTimersByTimeAsync(EXPORT_TIMEOUT_MS);
			refreshed(await json(200, {}));
			const error = await pending;
			expect(error).toMatchObject({ name: "TimeoutError" });
			expect(mockFetch).toHaveBeenCalledTimes(3);
			const [, retryInit] = mockFetch.mock.calls[2];
			expect(retryInit?.signal?.aborted).toBe(true);
		} finally {
			// The refresh is shared module state (`lib/http`): never leave it pending for later tests
			refreshed(new Response(null, { status: 500 }));
			vi.useRealTimers();
		}
	});

	it("works where AbortSignal.timeout does not exist (Safari before 16)", async () => {
		const timeout = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");
		// Without it in jsdom this would be a plain success test
		expect(timeout).toBeDefined();
		Reflect.deleteProperty(AbortSignal, "timeout");
		try {
			mockFetch.mockResolvedValueOnce(csvResponse(BYTES));
			const { blob } = await fetchStatsExport(query);
			expect(await readBytes(blob)).toEqual(BYTES);
		} finally {
			if (timeout) Object.defineProperty(AbortSignal, "timeout", timeout);
		}
	});

	it("a network failure rejects (shown as unavailable)", async () => {
		mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
		const error = await fetchStatsExport(query).catch((e: unknown) => e);
		expect(statsErrorMessage(error)).toBe(STATS_ERROR_TEXT.unavailable);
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

describe("rowsToCsv", () => {
	it("neutralises values a spreadsheet would run as a formula", () => {
		const csv = rowsToCsv([
			{
				adapter: '=HYPERLINK("https://evil.test")',
				event: "+1",
				day: "-2",
				bidder: "@SUM(A1)",
			},
		]);
		const [, row] = csv.split("\n");
		expect(row).toBe(`"'=HYPERLINK(""https://evil.test"")",'+1,'-2,'@SUM(A1)`);
	});

	it("keeps ordinary values and numbers as they are", () => {
		expect(rowsToCsv([{ event: "bidWon", count: 2, cpmAvg: null }])).toBe(
			"event,count,cpmAvg\nbidWon,2,",
		);
	});

	it("does not touch numbers: a negative number is not a formula", () => {
		expect(rowsToCsv([{ delta: -2, adapter: "-x" }])).toBe(
			"delta,adapter\n-2,'-x",
		);
	});

	it("is empty for no rows", () => {
		expect(rowsToCsv([])).toBe("");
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
