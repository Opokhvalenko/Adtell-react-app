import {
	type ColumnDef,
	flexRender,
	getCoreRowModel,
	getFilteredRowModel,
	getPaginationRowModel,
	getSortedRowModel,
	useReactTable,
} from "@tanstack/react-table";
import {
	ArrowDown,
	ArrowUp,
	ArrowUpDown,
	ChevronLeft,
	ChevronRight,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import { statsErrorMessage } from "../api";
import type { MetricKey, StatCell, StatRow } from "../types";
import { pageRangeLabel } from "../utils/summary";

const PAGE_SIZES = [25, 50, 100, 200, 500] as const;
const DEFAULT_PAGE_SIZE = 25;
/** Group columns get room for their longest usual value; metrics share one width. */
const COLUMN_WIDTHS: Record<string, string> = {
	day: "9rem",
	event: "12rem",
	adapter: "10rem",
};
const METRIC_COLUMN_WIDTH = "8.5rem";

type Props = {
	data: StatRow[];
	columns: ColumnDef<StatRow, StatCell>[];
	selectedMetrics: MetricKey[];
	isLoading?: boolean;
	error?: unknown;
};

type MaybeId = { id?: unknown };
type MaybeAccessorKey = { accessorKey?: string | number | symbol };
function getColId(c: ColumnDef<StatRow, StatCell>, index: number): string {
	const id = (c as MaybeId).id;
	if (typeof id === "string" && id) return id;
	const ak = (c as MaybeAccessorKey).accessorKey;
	if (
		typeof ak === "string" ||
		typeof ak === "number" ||
		typeof ak === "symbol"
	)
		return String(ak);
	return `col-${index}`;
}
export function StatsTable({
	data,
	columns,
	selectedMetrics,
	isLoading,
	error,
}: Props) {
	const pageSizeId = useId();
	const [pageIndex, setPageIndex] = useState(0);
	const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

	const table = useReactTable({
		data,
		columns,
		state: { pagination: { pageIndex, pageSize } },
		onPaginationChange: (updater) => {
			const next =
				typeof updater === "function"
					? updater({ pageIndex, pageSize })
					: updater;
			setPageIndex(next.pageIndex);
			setPageSize(next.pageSize);
		},
		getCoreRowModel: getCoreRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getPaginationRowModel: getPaginationRowModel(),
	});

	const metricIds = useMemo(
		() => new Set<string>(selectedMetrics),
		[selectedMetrics],
	);

	return (
		<div className="overflow-hidden rounded-card border border-border bg-surface">
			<div className="overflow-x-auto">
				<table className="min-w-full table-auto border-separate border-spacing-0 text-sm">
					<colgroup>
						{columns.map((c, i) => {
							const id = getColId(c, i);
							const w = COLUMN_WIDTHS[id] ?? METRIC_COLUMN_WIDTH;
							return <col key={id} style={{ width: w }} />;
						})}
					</colgroup>

					<thead>
						{table.getHeaderGroups().map((hg) => (
							<tr key={hg.id}>
								{hg.headers.map((h) => {
									const canSort = h.column.getCanSort();
									const sortHandler = h.column.getToggleSortingHandler();
									const sort = h.column.getIsSorted();

									return (
										<th
											key={h.id}
											aria-sort={
												sort === "asc"
													? "ascending"
													: sort === "desc"
														? "descending"
														: "none"
											}
											className="bg-surface-2/60 text-left align-bottom"
										>
											<div className="flex items-center justify-between px-3 pt-2">
												<button
													type="button"
													className="flex select-none items-center gap-1 rounded-control text-xs font-medium uppercase tracking-wider text-muted enabled:cursor-pointer enabled:hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
													onClick={
														canSort && sortHandler ? sortHandler : undefined
													}
													disabled={!canSort}
												>
													{flexRender(
														h.column.columnDef.header,
														h.getContext(),
													)}
													{sort === "asc" ? (
														<ArrowUp aria-hidden="true" className="size-3.5" />
													) : sort === "desc" ? (
														<ArrowDown
															aria-hidden="true"
															className="size-3.5"
														/>
													) : canSort ? (
														<ArrowUpDown
															aria-hidden="true"
															className="size-3.5 opacity-50"
														/>
													) : null}
												</button>
											</div>

											{h.column.getCanFilter() && (
												<div className="px-3 pb-2">
													<input
														className="h-8 w-full rounded-control border border-border bg-surface px-2 text-xs font-normal text-fg placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
														placeholder="Filter…"
														aria-label={`Filter ${String(
															h.column.columnDef.header ?? h.column.id,
														)}`}
														value={(h.column.getFilterValue() as string) ?? ""}
														onChange={(e) =>
															h.column.setFilterValue(e.target.value)
														}
													/>
												</div>
											)}
										</th>
									);
								})}
							</tr>
						))}
					</thead>

					<tbody>
						{isLoading ? (
							<tr>
								<td
									className="border-t border-border p-4 text-muted"
									colSpan={columns.length}
								>
									Loading…
								</td>
							</tr>
						) : error ? (
							<tr>
								<td
									role="alert"
									className="border-t border-border p-4 text-danger"
									colSpan={columns.length}
								>
									{statsErrorMessage(error)}
								</td>
							</tr>
						) : table.getRowModel().rows.length === 0 ? (
							<tr>
								<td
									className="border-t border-border p-4 text-muted"
									colSpan={columns.length}
								>
									No data
								</td>
							</tr>
						) : (
							table.getRowModel().rows.map((row) => (
								<tr
									key={row.id}
									className="transition-colors duration-150 hover:bg-surface-2/60"
								>
									{row.getVisibleCells().map((cell) => {
										const isMetric = metricIds.has(cell.column.id);
										return (
											<td
												key={cell.id}
												className={[
													"whitespace-nowrap border-t border-border px-3 py-2.5 align-top text-fg",
													isMetric ? "text-right tabular-nums" : "",
												].join(" ")}
											>
												{flexRender(
													cell.column.columnDef.cell,
													cell.getContext(),
												)}
											</td>
										);
									})}
								</tr>
							))
						)}
					</tbody>
				</table>
			</div>

			<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2.5 text-sm">
				<div className="flex items-center gap-2">
					<label htmlFor={pageSizeId} className="text-muted">
						Rows
					</label>
					<select
						id={pageSizeId}
						className="h-8 min-w-16 rounded-control border border-border bg-surface py-0 pl-2 pr-8 text-sm tabular-nums text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
						value={pageSize}
						onChange={(e) => table.setPageSize(Number(e.target.value))}
					>
						{PAGE_SIZES.map((n) => (
							<option key={n} value={n}>
								{n}
							</option>
						))}
					</select>
				</div>

				<div className="flex items-center gap-3">
					<span className="whitespace-nowrap tabular-nums text-muted">
						{pageRangeLabel(
							pageIndex,
							pageSize,
							table.getFilteredRowModel().rows.length,
						)}
					</span>
					<div className="flex items-center gap-1">
						{[
							{
								label: "Previous page",
								Icon: ChevronLeft,
								act: () => table.previousPage(),
								dis: !table.getCanPreviousPage(),
							},
							{
								label: "Next page",
								Icon: ChevronRight,
								act: () => table.nextPage(),
								dis: !table.getCanNextPage(),
							},
						].map(({ label, Icon, act, dis }) => (
							<button
								key={label}
								type="button"
								onClick={act}
								disabled={dis}
								aria-label={label}
								className="flex size-8 items-center justify-center rounded-control border border-border bg-surface text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40"
							>
								<Icon aria-hidden="true" className="size-4" />
							</button>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}

export default StatsTable;
