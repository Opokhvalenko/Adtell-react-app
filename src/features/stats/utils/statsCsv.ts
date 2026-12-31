import {
	adapterLabel,
	eventLabel,
	GROUP_HEADERS,
} from "../constants/eventNames";
import { METRICS, REVENUE } from "../constants/metrics";
import type { AdNames } from "../hooks/useAdNames";
import type { GroupKey, MetricKey, StatRow } from "../types";
import { tableToCsv } from "./csv";
import { revenueOf } from "./revenue";

/** The column only the file has: in the table the name stands in the Creative ID cell. */
const AD_HEADER = "Ad";

/** What the table shows besides its rows. */
export type CsvView = {
	groupKeys: readonly GroupKey[];
	metrics: readonly MetricKey[];
	adNames: AdNames;
};

type Column = {
	header: string;
	/** `null`: an empty cell, where the table has a dash. */
	value: (row: StatRow) => string | null;
};

/** The number of the screen without its thousands separators: a spreadsheet reads it as a number. */
function numberText(
	{ fmt }: { fmt: (n: number) => string },
	value: number | null | undefined,
): string | null {
	return value == null ? null : fmt(value).replaceAll(",", "");
}

function groupColumns(key: GroupKey, adNames: AdNames): Column[] {
	const header = GROUP_HEADERS[key];
	switch (key) {
		case "event":
			return [{ header, value: (r) => (r.event ? eventLabel(r.event) : null) }];
		case "adapter":
			return [
				{
					header,
					value: (r) => (r.adapter ? adapterLabel(r.adapter) : null),
				},
			];
		case "creativeId":
			return [
				{ header, value: (r) => r.creativeId ?? null },
				{
					header: AD_HEADER,
					value: (r) => adNames.get(r.creativeId ?? "") ?? null,
				},
			];
		case "cpm":
			return [{ header, value: (r) => numberText(METRICS.cpmAvg, r.cpm) }];
		default:
			// Days and hours as they are stored, so a spreadsheet can sort them
			return [{ header, value: (r) => r[key] ?? null }];
	}
}

/** The rows in the words and columns of the table, in the order given: for the file and for Copy. */
export function statsCsv(
	rows: readonly StatRow[],
	{ groupKeys, metrics, adNames }: CsvView,
	lineEnd?: string,
): string {
	const columns: Column[] = [
		...groupKeys.flatMap((key) => groupColumns(key, adNames)),
		...metrics.map((key) => ({
			header: METRICS[key].label,
			value: (row: StatRow) => numberText(METRICS[key], row[key]),
		})),
		{
			header: REVENUE.label,
			value: (row) => numberText(REVENUE, revenueOf(row)),
		},
	];
	return tableToCsv(
		[
			columns.map((c) => c.header),
			...rows.map((row) => columns.map((c) => c.value(row))),
		],
		lineEnd,
	);
}
