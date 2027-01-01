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
import { METRICS, REVENUE, REVENUE_KEY } from "../constants/metrics";
import type { GroupKey, MetricKey, StatCell, StatRow } from "../types";
import { formatUtcHour } from "../utils/dates";
import { revenueOf } from "../utils/revenue";
import { type AdNames, NO_NAMES } from "./useAdNames";

const column = createColumnHelper<StatRow>();
/** Labels sort the same for every visitor, whatever the browser language. */
const SORT_LOCALE = "en";
const CPM_DECIMALS = 2;
const UNKNOWN_RANK = -1;

/** An unknown number («—») stands below 0; as `null` it would have no fixed place beside it. */
const byNumber: SortingFn<StatRow> = (a, b, id) => {
	const [left, right] = [a, b].map((row) => {
		const value = row.getValue(id);
		return typeof value === "number" ? value : UNKNOWN_RANK;
	});
	return left - right;
};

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

/** The group values that are plain text; `cpm` and `creativeId` have columns of their own. */
type TextGroupKey = Exclude<GroupKey, "cpm" | "creativeId">;

/** What each group column shows for its raw value; the raw value stays in the tooltip. */
const GROUP_CELL_LABEL: Record<TextGroupKey, (raw: string) => string> = {
	day: dayLabel,
	hour: hourLabel,
	event: eventLabel,
	adapter: adapterLabel,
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

/** The ID, under the name when the ad is the visitor's own; sorted by what is read first. */
function creativeColumn(names: AdNames): ColumnDef<StatRow, StatCell> {
	return column.accessor((r): StatCell => r.creativeId ?? "", {
		id: "creativeId",
		header: GROUP_HEADERS.creativeId,
		cell: (info) => {
			const id = rawText(info.getValue());
			const name = names.get(id);
			if (!name) return id || NO_VALUE;
			return (
				<span className="block max-w-64 whitespace-normal wrap-anywhere">
					<span className="block">{name}</span>
					<span className="block text-xs text-muted sm:whitespace-nowrap">
						{id}
					</span>
				</span>
			);
		},
		sortingFn: byLabel((id) => names.get(id) || id),
	});
}

/** Always shown, unlike the metrics. */
const revenueColumn = column.accessor((r): StatCell => revenueOf(r), {
	id: REVENUE_KEY,
	header: REVENUE.label,
	cell: (info) => {
		const value = info.getValue();
		return (
			<span className="tabular-nums">
				{REVENUE.fmt(typeof value === "number" ? value : null)}
			</span>
		);
	},
	sortingFn: "basic",
	sortDescFirst: true,
});

function groupColumn(
	key: GroupKey,
	names: AdNames,
): ColumnDef<StatRow, StatCell> {
	if (key === "cpm") return cpmColumn();
	if (key === "creativeId") return creativeColumn(names);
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
	adNames: AdNames = NO_NAMES,
): {
	columns: ColumnDef<StatRow, StatCell>[];
} {
	const groupCols = useMemo(
		() => groupKeys.map((key) => groupColumn(key, adNames)),
		[groupKeys, adNames],
	);

	const metricCols = useMemo(
		() =>
			selectedMetrics.map((k) =>
				column.accessor((row): StatCell => row[k] ?? null, {
					id: k,
					header: METRICS[k].label,
					sortingFn: byNumber,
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
		() => [...groupCols, ...metricCols, revenueColumn],
		[groupCols, metricCols],
	);

	return { columns };
}

export default useColumns;
