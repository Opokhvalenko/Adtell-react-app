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
	LoaderCircle,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import { NAV_TEXT } from "@/components/nav/navText";
import { Button } from "@/components/ui/Button";
import { isSessionExpired } from "@/lib/requestError";
import { useAuth } from "@/store/auth";
import { statsErrorMessage } from "../api";
import type { MetricKey, StatCell, StatRow } from "../types";
import { pageRangeLabel } from "../utils/summary";

const PAGE_SIZES = [25, 50, 100, 200, 500] as const;
export const DEFAULT_PAGE_SIZE = 25;
/** Group columns get room for their longest usual value; metrics share one width. */
const COLUMN_WIDTHS: Record<string, string> = {
	day: "9rem",
	event: "10rem",
	adapter: "10rem",
};
const METRIC_COLUMN_WIDTH = "8.5rem";

export const TABLE_TEXT = {
	loading: "Loading…",
	empty: "No data",
	retry: "Try again",
	retrying: "Trying again…",
	updating: "Updating…",
	rows: "Rows",
	filter: "Filter…",
	filterLabel: (column: string) => `Filter ${column}`,
	frame: "Statistics table",
} as const;

type Props = {
	data: StatRow[];
	columns: ColumnDef<StatRow, StatCell>[];
	selectedMetrics: MetricKey[];
	isLoading?: boolean;
	error?: unknown;
	/** Asks for the rows again after an error. */
	onRetry?: () => void;
	/** «Try again» is on its way: the error row stays (with its focused button) and says so. */
	retrying?: boolean;
	/** The shown rows are being replaced (Group by waiting or a background refetch); the page shows the sign. */
	refreshing?: boolean;
	/** Rows per page; kept by the page, so a new grouping (which remounts the table) keeps it. */
	pageSize: number;
	setPageSize: (size: number) => void;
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
	onRetry,
	retrying = false,
	refreshing = false,
	pageSize,
	setPageSize,
}: Props) {
	const pageSizeId = useId();
	const endExpiredSession = useAuth((s) => s.endExpiredSession);
	// A retry cannot bring a dead session back: the row offers Sign in instead
	const expired = !retrying && isSessionExpired(error);
	/**
	 * The body shows only its message row. A failed refetch keeps the old rows in `data`, so the
	 * pager must not count or page through them. Only the label and the buttons follow this:
	 * swapping `data` itself would give the table a new array and send the reader to page 1.
	 */
	const showsMessage = retrying || (!isLoading && Boolean(error));
	const [pageIndex, setPageIndex] = useState(0);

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
			<section
				aria-label={TABLE_TEXT.frame}
				// Never while retrying: a busy region could hold back the alert in the error row
				aria-busy={refreshing || undefined}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable table must be reachable by keyboard (WCAG 2.1.1)
				tabIndex={0}
				className="@container scroll-fade-x overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
			>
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
									const isMetric = metricIds.has(h.column.id);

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
											className={[
												"bg-surface-2/60 align-top",
												isMetric ? "text-right" : "text-left",
											].join(" ")}
										>
											<div
												className={[
													"flex items-center px-3 pt-2",
													isMetric ? "justify-end" : "justify-between",
												].join(" ")}
											>
												<button
													type="button"
													className="flex select-none items-center gap-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded-control text-xs font-medium uppercase tracking-wider text-muted enabled:cursor-pointer enabled:hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
														className="h-8 pointer-coarse:h-11 w-full rounded-control border border-control bg-surface px-2 text-xs font-normal text-fg placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
														placeholder={TABLE_TEXT.filter}
														aria-label={TABLE_TEXT.filterLabel(
															typeof h.column.columnDef.header === "string"
																? h.column.columnDef.header
																: h.column.id,
														)}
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
						{/* Retrying first: a refetch with no data is «loading», which would swap this row
						    (and its focused button) for the loading row. One element for both, so the
						    button is the same node and keeps focus. */}
						{showsMessage ? (
							<tr>
								<td
									role="alert"
									className={`border-t border-border p-4 ${retrying ? "text-muted" : "text-danger"}`}
									colSpan={columns.length}
								>
									{/* In view on a phone too: the row is as wide as the table, the screen is not */}
									<div className="table-message flex flex-wrap items-center gap-3">
										<span className="flex items-center gap-2">
											{retrying && (
												<LoaderCircle
													aria-hidden="true"
													className="size-4 animate-spin"
												/>
											)}
											{retrying
												? TABLE_TEXT.retrying
												: statsErrorMessage(error)}
										</span>
										{/* Both branches are a Button in the same place, so a focused Try
										    whose retry ends in a 401 keeps focus as Sign in */}
										{expired ? (
											<Button
												variant="secondary"
												size="sm"
												onClick={endExpiredSession}
											>
												{NAV_TEXT.signIn}
											</Button>
										) : (
											onRetry && (
												<Button
													variant="secondary"
													size="sm"
													aria-disabled={retrying || undefined}
													onClick={() => {
														if (!retrying) onRetry();
													}}
												>
													{TABLE_TEXT.retry}
												</Button>
											)
										)}
									</div>
								</td>
							</tr>
						) : isLoading ? (
							<tr>
								<td
									className="border-t border-border p-4 text-muted"
									colSpan={columns.length}
								>
									{TABLE_TEXT.loading}
								</td>
							</tr>
						) : table.getRowModel().rows.length === 0 ? (
							<tr>
								<td
									className="border-t border-border p-4 text-muted"
									colSpan={columns.length}
								>
									{TABLE_TEXT.empty}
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
			</section>

			<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2.5 text-sm">
				<div className="flex items-center gap-2">
					<label htmlFor={pageSizeId} className="text-muted">
						{TABLE_TEXT.rows}
					</label>
					<select
						id={pageSizeId}
						className="h-8 pointer-coarse:h-11 min-w-16 rounded-control border border-control bg-surface py-0 pl-2 pr-8 text-sm tabular-nums text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
							showsMessage ? 0 : table.getFilteredRowModel().rows.length,
						)}
					</span>
					<div className="flex items-center gap-1">
						{[
							{
								label: "Previous page",
								Icon: ChevronLeft,
								act: () => table.previousPage(),
								dis: showsMessage || !table.getCanPreviousPage(),
							},
							{
								label: "Next page",
								Icon: ChevronRight,
								act: () => table.nextPage(),
								dis: showsMessage || !table.getCanNextPage(),
							},
						].map(({ label, Icon, act, dis }) => (
							<button
								key={label}
								type="button"
								onClick={act}
								disabled={dis}
								aria-label={label}
								className="flex size-8 pointer-coarse:size-11 items-center justify-center rounded-control border border-border bg-surface text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40"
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
