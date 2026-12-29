import {
	type ColumnDef,
	createColumnHelper,
	type SortingFn,
} from "@tanstack/react-table";
import { useMemo } from "react";
import { formatAbsoluteDate } from "@/lib/format";
import {
	adapterLabel,
	eventLabel,
	GROUP_HEADERS,
	NO_VALUE,
} from "../constants/eventNames";
import { METRICS } from "../constants/metrics";
import type { GroupKey, MetricKey, StatCell, StatRow } from "../types";
import { formatUtcHour } from "../utils/dates";

const column = createColumnHelper<StatRow>();
/** Labels sort the same for every visitor, whatever the browser language. */
const SORT_LOCALE = "en";
const CPM_DECIMALS = 2;

/** "13 Dec 2026" for a stored day; a value that is not a real day shows as it is. */
function dayLabel(raw: string): string {
	if (raw === "") return NO_VALUE;
	return formatAbsoluteDate(raw) ?? raw;
}

/** "13 Dec 2026, 12:00" for a stored hour; anything else shows as it is. */
function hourLabel(raw: string): string {
	if (raw === "") return NO_VALUE;
	return formatUtcHour(raw) ?? raw;
}

/** The group values that are text; `cpm` is a number and has its own column. */
type TextGroupKey = Exclude<GroupKey, "cpm">;

/** What each group column shows for its raw value; the raw value stays in CSV and the tooltip. */
const GROUP_CELL_LABEL: Record<TextGroupKey, (raw: string) => string> = {
	day: dayLabel,
	hour: hourLabel,
	event: eventLabel,
	adapter: adapterLabel,
	creativeId: (raw) => raw || NO_VALUE,
};
/** Dates sort by their text (ISO); labels would put "1 Jan" before "9 Dec". */
const DATE_KEYS: readonly GroupKey[] = ["day", "hour"];

function rawText(value: StatCell): string {
	return typeof value === "string" ? value : "";
}

/** Event and Adapter sort by what the visitor reads; "—" (empty) comes first ascending. */
function byLabel(toLabel: (raw: string) => string): SortingFn<StatRow> {
	return (a, b, columnId) => {
		const left = rawText(a.getValue<StatCell>(columnId));
		const right = rawText(b.getValue<StatCell>(columnId));
		if (left === "" || right === "")
			return Number(left !== "") - Number(right !== "");
		return toLabel(left).localeCompare(toLabel(right), SORT_LOCALE);
	};
}

/** A price: sorted and shown as a number, "2.60". */
function cpmColumn(): ColumnDef<StatRow, StatCell> {
	return column.accessor((r): StatCell => r.cpm ?? null, {
		id: "cpm",
		header: GROUP_HEADERS.cpm,
		cell: (info) => {
			const value = info.getValue();
			return typeof value === "number" ? value.toFixed(CPM_DECIMALS) : NO_VALUE;
		},
		sortingFn: "basic",
	});
}

function groupColumn(key: GroupKey): ColumnDef<StatRow, StatCell> {
	if (key === "cpm") return cpmColumn();
	const isDate = DATE_KEYS.includes(key);
	const toLabel = GROUP_CELL_LABEL[key];
	return column.accessor((r): StatCell => r[key] ?? "", {
		id: key,
		header: GROUP_HEADERS[key],
		cell: (info) => {
			const raw = rawText(info.getValue());
			const shown = toLabel(raw);
			return (
				<span
					className={isDate ? "tabular-nums" : undefined}
					title={shown !== raw && raw !== "" ? raw : undefined}
				>
					{shown}
				</span>
			);
		},
		sortingFn: isDate ? "alphanumeric" : byLabel(toLabel),
	});
}

/**
 * Every accessor returns the one `StatCell` type, so group and metric columns share a type and
 * the list needs no cast (cell callbacks are contravariant: a `string` column is not a `StatCell` one).
 * Only the keys the rows are grouped by get a column: the others would be empty.
 */
export function useColumns(
	groupKeys: readonly GroupKey[],
	selectedMetrics: MetricKey[],
): {
	columns: ColumnDef<StatRow, StatCell>[];
} {
	const groupCols = useMemo(() => groupKeys.map(groupColumn), [groupKeys]);

	const metricCols = useMemo(
		() =>
			selectedMetrics.map((k) =>
				column.accessor((row): StatCell => row[k] ?? null, {
					id: k,
					header: METRICS[k].label,
					cell: (info) => {
						const value = info.getValue();
						return (
							<span className="tabular-nums">
								{METRICS[k].fmt(typeof value === "number" ? value : null)}
							</span>
						);
					},
				}),
			),
		[selectedMetrics],
	);

	const columns = useMemo(
		() => [...groupCols, ...metricCols],
		[groupCols, metricCols],
	);

	return { columns };
}

export default useColumns;
