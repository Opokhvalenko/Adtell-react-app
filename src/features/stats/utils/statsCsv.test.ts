import { describe, expect, it } from "vitest";
import { NO_NAMES } from "../hooks/useAdNames";
import { GROUP_KEYS, METRIC_KEYS, type StatRow } from "../types";
import { statsCsv } from "./statsCsv";

const ROW: StatRow = {
	day: "2026-12-29",
	hour: "2026-12-29T12:00Z",
	event: "bidWon",
	adapter: "adtell",
	creativeId: "ad-1",
	cpm: 2.6,
	count: 12345,
	bids: 1600,
	wins: 1500,
	cpmAvg: 2.6,
};
const ALL = {
	groupKeys: GROUP_KEYS,
	metrics: METRIC_KEYS,
	adNames: new Map([["ad-1", "Зимовий розпродаж"]]),
};
const lines = (csv: string) => csv.split("\n");

describe("statsCsv", () => {
	it("has the headers and words of the table; days, hours and counts stay values", () => {
		expect(lines(statsCsv([ROW], ALL))).toEqual([
			'Day (UTC),Hour (UTC),Event,Adapter,Creative ID,Ad,"CPM, USD",Events,Bids,Wins,"eCPM, USD","Revenue, USD"',
			"2026-12-29,2026-12-29T12:00Z,Bid won,AdTell ad,ad-1,Зимовий розпродаж,2.60,12345,1600,1500,2.60,3.900",
		]);
	});

	it("has only the columns the table shows, revenue always", () => {
		const csv = statsCsv([ROW], {
			groupKeys: ["event"],
			metrics: ["wins"],
			adNames: NO_NAMES,
		});
		expect(lines(csv)).toEqual([
			'Event,Wins,"Revenue, USD"',
			"Bid won,1500,3.900",
		]);
		expect(
			lines(
				statsCsv([ROW], {
					groupKeys: ["event"],
					metrics: [],
					adNames: NO_NAMES,
				}),
			)[0],
		).toBe('Event,"Revenue, USD"');
	});

	it("leaves a cell empty where the table has a dash", () => {
		const empty: StatRow = {
			event: "pageLoad",
			adapter: null,
			creativeId: "",
			cpm: null,
			count: 1,
			bids: null,
			wins: 2,
			cpmAvg: null,
		};
		// The first row lacks some keys: the columns do not depend on it
		expect(lines(statsCsv([empty, ROW], ALL)).slice(1)).toEqual([
			",,Page view,,,,,1,,2,,",
			"2026-12-29,2026-12-29T12:00Z,Bid won,AdTell ad,ad-1,Зимовий розпродаж,2.60,12345,1600,1500,2.60,3.900",
		]);
	});

	it("rounds a price as the screen does and writes no thousands separators", () => {
		const csv = statsCsv(
			[{ event: "bidWon", count: 1, wins: 2_000_001, cpmAvg: 1000 }],
			{ groupKeys: ["event"], metrics: ["cpmAvg"], adNames: NO_NAMES },
		);
		expect(lines(csv)[1]).toBe("Bid won,1000.00,2000001.000");
	});

	it("an ad of another account has its ID and an empty name", () => {
		const csv = statsCsv([{ ...ROW, creativeId: "house-1" }], {
			...ALL,
			groupKeys: ["creativeId"],
			metrics: [],
		});
		expect(lines(csv)).toEqual([
			'Creative ID,Ad,"Revenue, USD"',
			"house-1,,3.900",
		]);
	});

	it("neutralises a formula in a name, an ID and an unknown event", () => {
		const csv = statsCsv([{ ...ROW, event: "=1+1", creativeId: "@id" }], {
			groupKeys: ["event", "creativeId"],
			metrics: [],
			adNames: new Map([["@id", "=SUM(A1)"]]),
		});
		expect(lines(csv)[1]).toBe("'=1+1,'@id,'=SUM(A1),3.900");
	});

	it("has the headers even without rows", () => {
		expect(
			statsCsv([], { groupKeys: ["event"], metrics: [], adNames: NO_NAMES }),
		).toBe('Event,"Revenue, USD"');
	});

	it("ends the lines as asked, never inside a value", () => {
		const csv = statsCsv(
			[ROW],
			{
				groupKeys: ["creativeId"],
				metrics: [],
				adNames: new Map([["ad-1", "two\nlines"]]),
			},
			"\r\n",
		);
		expect(csv).toBe('Creative ID,Ad,"Revenue, USD"\r\nad-1,two lines,3.900');
	});
});
