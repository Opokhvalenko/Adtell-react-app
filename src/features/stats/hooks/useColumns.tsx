import {
	type ColumnDef,
	createColumnHelper,
	type FilterFn,
	type SortingFn,
} from "@tanstack/react-table";
import { useMemo } from "react";
import { formatAbsoluteDate } from "@/lib/format";
import {
	adapterLabel,
	DAY_HEADER,
	eventLabel,
	GROUP_LABELS,
	NO_VALUE,
} from "../constants/eventNames";
import { METRICS } from "../constants/metrics";
import type { GroupKey, MetricKey, StatCell, StatRow } from "../types";

const column = createColumnHelper<StatRow>();
/** Labels sort the same for every visitor, whatever the browser language. */
const SORT_LOCALE = "en";

/** "13 Dec 2026" for a stored day; a value that is not a real day shows as it is. */
function dayLabel(raw: string): string {
	if (raw === "") return NO_VALUE;
	return formatAbsoluteDate(raw) ?? raw;
}

/** What each group column shows for its raw value; the raw value stays in CSV and the tooltip. */
const GROUP_CELL_LABEL: Record<GroupKey, (raw: string) => string> = {
	day: dayLabel,
	event: eventLabel,
	adapter: adapterLabel,
};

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

/** Matches what the cell shows or the raw value, so "Bid won" and "bidWon" both find a row. */
function labelOrRaw(toLabel: (raw: string) => string): FilterFn<StatRow> {
	return (row, columnId, filterValue: unknown) => {
		const needle =
			typeof filterValue === "string" ? filterValue.trim().toLowerCase() : "";
		if (needle === "") return true;
		const raw = rawText(row.getValue<StatCell>(columnId));
		return (
			toLabel(raw).toLowerCase().includes(needle) ||
			raw.toLowerCase().includes(needle)
		);
	};
}

function groupColumn(key: GroupKey): ColumnDef<StatRow, StatCell> {
	const toLabel = GROUP_CELL_LABEL[key];
	return column.accessor((r): StatCell => r[key] ?? "", {
		id: key,
		header: key === "day" ? DAY_HEADER : GROUP_LABELS[key],
		cell: (info) => {
			const raw = rawText(info.getValue());
			const shown = toLabel(raw);
			return (
				<span
					className={key === "day" ? "tabular-nums" : undefined}
					title={shown !== raw && raw !== "" ? raw : undefined}
				>
					{shown}
				</span>
			);
		},
		// ISO days sort by their text; labels would put "1 Jan" before "9 Dec"
		sortingFn: key === "day" ? "alphanumeric" : byLabel(toLabel),
		filterFn: labelOrRaw(toLabel),
		enableSorting: true,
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
					enableSorting: true,
					enableColumnFilter: false,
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
