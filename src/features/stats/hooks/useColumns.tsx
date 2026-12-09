import { type ColumnDef, createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import { METRICS } from "../constants/metrics";
import type { MetricKey, StatCell, StatRow } from "../types";

const column = createColumnHelper<StatRow>();

/**
 * Every accessor returns the one `StatCell` type, so group and metric columns share a type and
 * the list needs no cast (cell callbacks are contravariant: a `string` column is not a `StatCell` one).
 */
export function useColumns(selectedMetrics: MetricKey[]): {
	columns: ColumnDef<StatRow, StatCell>[];
} {
	const dimCols = useMemo(
		() => [
			column.accessor((r): StatCell => r.day ?? "", {
				id: "day",
				header: "Day (UTC)",
				cell: (info) => (
					<span className="font-mono tabular-nums">{info.getValue()}</span>
				),
				enableSorting: true,
			}),
			column.accessor((r): StatCell => r.event ?? "", {
				id: "event",
				header: "Event",
				enableSorting: true,
			}),
			column.accessor((r): StatCell => r.adapter ?? "", {
				id: "adapter",
				header: "Adapter",
				enableSorting: true,
			}),
		],
		[],
	);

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
		() => [...dimCols, ...metricCols],
		[dimCols, metricCols],
	);

	return { columns };
}

export default useColumns;
