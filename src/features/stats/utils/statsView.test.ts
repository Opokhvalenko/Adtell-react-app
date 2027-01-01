import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { METRIC_KEYS } from "../types";
import {
	adStatsSearch,
	readStatsView,
	type StatsView,
	statsViewSearch,
} from "./statsView";

const NOW = new Date("2026-12-14T10:00:00Z");
const START: StatsView = {
	from: "2026-12-12",
	to: "2026-12-14",
	groupBy: "day,event,adapter",
	metrics: [...METRIC_KEYS],
	filters: {},
};
const START_RANGE = { from: START.from, to: START.to };
const rangeOf = (search: string) => {
	const { from, to } = readStatsView(search);
	return { from, to };
};

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("a view in the address", () => {
	it("the start view is an address with nothing after it", () => {
		expect(readStatsView("")).toEqual(START);
		expect(statsViewSearch(START)).toBe("");
	});

	it("an old link that names the three columns there were keeps them, without Bids", () => {
		const old = "?metrics=count,wins,cpmAvg";
		expect(readStatsView(old).metrics).toEqual(["count", "wins", "cpmAvg"]);
		expect(statsViewSearch(readStatsView(old))).toContain(
			"metrics=count%2Cwins%2CcpmAvg",
		);
	});

	it("one ad: every day that still has all its events, not the start three", () => {
		expect(readStatsView(adStatsSearch("a1"))).toEqual({
			...START,
			from: "2026-12-07",
			filters: { creativeId: "a1" },
		});
	});

	it("any other view comes back as it was, special characters too", () => {
		const view: StatsView = {
			from: "2026-12-10",
			to: "2026-12-11",
			groupBy: "hour,creativeId",
			metrics: ["wins"],
			filters: {
				event: "bidWon",
				adapter: "adtell",
				creativeId: "a&b=ї+ 🎉%",
				cpmMin: 0,
				cpmMax: 2.05,
			},
		};
		expect(readStatsView(statsViewSearch(view))).toEqual(view);
	});

	it("one changed choice names the dates and the grouping too: the same days tomorrow", () => {
		const search = statsViewSearch({ ...START, filters: { event: "bidWon" } });
		vi.setSystemTime(new Date("2026-12-15T10:00:00Z"));
		expect(readStatsView(search)).toEqual({
			...START,
			filters: { event: "bidWon" },
		});
	});

	it("the start view of yesterday is named after midnight, not left plain", () => {
		vi.setSystemTime(new Date("2026-12-15T00:01:00Z"));
		expect(rangeOf(statsViewSearch(START))).toEqual(START_RANGE);
	});

	it("all columns off is a view; unknown columns are not", () => {
		const none = statsViewSearch({ ...START, metrics: [] });
		expect(readStatsView(none).metrics).toEqual([]);
		expect(readStatsView("?metrics=foo").metrics).toEqual([...METRIC_KEYS]);
		expect(readStatsView("?metrics=wins,foo,count").metrics).toEqual([
			"count",
			"wins",
		]);
	});
});

describe("an address that cannot be true", () => {
	it("gives the start view when nothing in it is usable", () => {
		expect(
			readStatsView(
				"?from=2026-02-31&groupBy=foo&cpmMin=abc&event=x&adapter=__proto__&creativeId=+&page=3",
			),
		).toEqual(START);
	});

	it.each([
		["a day that does not exist", "from=2026-02-31&to=2026-03-02"],
		["not a day", "from=yesterday&to=2026-12-11T00:00"],
		["from after to", "from=2026-12-11&to=2026-12-10"],
		["91 days", "from=2026-09-01&to=2026-11-30"],
		["before the first day the backend takes", "from=1969-12-31&to=1970-01-02"],
		["after the last one", "from=2106-02-06&to=2106-02-07"],
	])("dates: %s → the start dates", (_case, query) => {
		expect(rangeOf(`?${query}`)).toEqual(START_RANGE);
	});

	it("90 days and one day are ranges", () => {
		expect(rangeOf("?from=2026-09-02&to=2026-11-30")).toEqual({
			from: "2026-09-02",
			to: "2026-11-30",
		});
		expect(rangeOf("?from=2026-12-10&to=2026-12-10")).toEqual({
			from: "2026-12-10",
			to: "2026-12-10",
		});
	});

	it("the rest of the link still works", () => {
		expect(
			readStatsView("?from=nope&groupBy=foo,event&event=bidWon&cpmMin=x"),
		).toEqual({ ...START, groupBy: "event", filters: { event: "bidWon" } });
	});

	it.each([
		["cpmMin=0", { cpmMin: 0 }],
		["cpmMin=5&cpmMax=1", {}],
		["cpmMin=abc&cpmMax=5", { cpmMax: 5 }],
		["cpmMin=1001", {}],
		["cpmMin=-1&cpmMax=1e2", {}],
	])("prices: %s → %j", (query, filters) => {
		expect(readStatsView(`?${query}`).filters).toEqual(filters);
	});

	it("a creative ID the backend would refuse is ignored; 128 whole characters are not", () => {
		const longest = "🎉".repeat(128);
		const idOf = (id: string) =>
			readStatsView(`?creativeId=${encodeURIComponent(id)}`).filters.creativeId;
		expect(idOf(longest)).toBe(longest);
		expect(idOf(`${longest}a`)).toBeUndefined();
	});
});
