import {
	type ColumnDef,
	flexRender,
	getCoreRowModel,
	getPaginationRowModel,
	getSortedRowModel,
	type SortingState,
	useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, LoaderCircle } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { NAV_TEXT } from "@/components/nav/navText";
import { Button } from "@/components/ui/Button";
import { formatFullCount } from "@/lib/format";
import { isSessionExpired } from "@/lib/requestError";
import { useAuth } from "@/store/auth";
import { statsErrorMessage } from "../api";
import type { GroupKey, MetricKey, StatCell, StatRow } from "../types";
import { BLOCK_ROWS, pageInBlock } from "../utils/statsBlock";
import { RETENTION_TEXT } from "./Controls";
import { TablePager } from "./TablePager";

/** Group columns get room for their longest usual value; metrics share one width. */
const COLUMN_WIDTHS: Record<string, string> = {
	day: "9rem",
	hour: "12rem",
	event: "10rem",
	adapter: "10rem",
	creativeId: "10rem",
};
const METRIC_COLUMN_WIDTH = "8.5rem";
/** A price is a group value, but reads like the numbers: right-aligned. */
const PRICE_COLUMN: GroupKey = "cpm";

export const TABLE_TEXT = {
	loading: "Loading…",
	empty: "No data",
	retry: "Try again",
	retrying: "Trying again…",
	tooManyToSort: `Sorting works up to ${formatFullCount(BLOCK_ROWS)} rows. Choose fewer days or groups.`,
	frame: "Statistics table",
} as const;

type Props = {
	/** The loaded block of rows; `totalRows` counts all of them. */
	data: StatRow[];
	totalRows: number;
	columns: ColumnDef<StatRow, StatCell>[];
	selectedMetrics: MetricKey[];
	isLoading?: boolean;
	error?: unknown;
	/** The whole range is older than the events the backend keeps: no rows means deleted. */
	allDeleted?: boolean;
	/** Asks for the rows again after an error. */
	onRetry?: () => void;
	/** «Try again» is on its way: the error row stays (with its focused button) and says so. */
	retrying?: boolean;
	/** The shown rows are being replaced: new filters, another page or a background refetch. */
	refreshing?: boolean;
	/** The rows belong to an earlier request: Next and Previous wait. */
	waiting?: boolean;
	/** The awaited rows were asked for with Next or Previous. */
	turningPage?: boolean;
	/** Over all rows, from 0; kept by the page, as a new grouping remounts the table. */
	pageIndex: number;
	pageSize: number;
	onPage: (index: number) => void;
	onPageSize: (size: number) => void;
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
	totalRows,
	columns,
	selectedMetrics,
	isLoading = false,
	error,
	allDeleted = false,
	onRetry,
	retrying = false,
	refreshing = false,
	waiting = false,
	turningPage = false,
	pageIndex,
	pageSize,
	onPage,
	onPageSize,
}: Props) {
	const sortHintId = useId();
	const endExpiredSession = useAuth((s) => s.endExpiredSession);
	// A retry cannot bring a dead session back: the row offers Sign in instead
	const expired = !retrying && isSessionExpired(error);
	/**
	 * The body shows only its message row. A failed refetch keeps the old rows in `data`, so the
	 * pager must not count or page through them.
	 */
	const showsMessage = retrying || (!isLoading && Boolean(error));
	const [sorting, setSorting] = useState<SortingState>([]);
	// Sorting one block of many would pass for sorting them all; the API has no sorting of its own
	const sortable = totalRows <= BLOCK_ROWS;
	// Cleared, not only ignored: it must not come back with the next short answer
	if (!sortable && sorting.length > 0) setSorting([]);

	const table = useReactTable({
		data,
		columns,
		state: {
			pagination: { pageIndex: pageInBlock(pageIndex, pageSize), pageSize },
			sorting,
		},
		onSortingChange: (updater) => {
			setSorting(updater);
			onPage(0);
		},
		// The page belongs to the parent, so the library has nothing to reset
		autoResetPageIndex: false,
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getPaginationRowModel: getPaginationRowModel(),
	});

	const numberIds = useMemo(
		() => new Set<string>([...selectedMetrics, PRICE_COLUMN]),
		[selectedMetrics],
	);

	return (
		<div className="overflow-hidden rounded-card border border-border bg-surface">
			{!sortable && (
				<p
					id={sortHintId}
					className="border-b border-border px-3 py-2 text-xs text-muted"
				>
					{TABLE_TEXT.tooManyToSort}
				</p>
			)}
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
									const sortHandler = h.column.getToggleSortingHandler();
									const sort = h.column.getIsSorted();
									const isNumber = numberIds.has(h.column.id);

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
												isNumber ? "text-right" : "text-left",
											].join(" ")}
										>
											<div
												className={[
													"flex items-center px-3 pt-2",
													isNumber ? "justify-end" : "justify-between",
												].join(" ")}
											>
												<button
													type="button"
													aria-disabled={!sortable || undefined}
													aria-describedby={sortable ? undefined : sortHintId}
													className="flex select-none items-center gap-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded-control text-xs font-medium uppercase tracking-wider text-muted cursor-pointer hover:text-fg aria-disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
													onClick={sortable ? sortHandler : undefined}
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
													) : sortable ? (
														<ArrowUpDown
															aria-hidden="true"
															className="size-3.5 opacity-50"
														/>
													) : null}
												</button>
											</div>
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
									{allDeleted ? RETENTION_TEXT.deleted : TABLE_TEXT.empty}
								</td>
							</tr>
						) : (
							table.getRowModel().rows.map((row) => (
								<tr
									key={row.id}
									className="transition-colors duration-150 hover:bg-surface-2/60"
								>
									{row.getVisibleCells().map((cell) => {
										const isNumber = numberIds.has(cell.column.id);
										return (
											<td
												key={cell.id}
												className={[
													"whitespace-nowrap border-t border-border px-3 py-2.5 align-top text-fg",
													isNumber ? "text-right tabular-nums" : "",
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

			<TablePager
				pageIndex={pageIndex}
				pageSize={pageSize}
				totalRows={showsMessage || isLoading ? 0 : totalRows}
				waiting={waiting}
				failed={showsMessage}
				turningPage={turningPage}
				onPage={onPage}
				onPageSize={onPageSize}
			/>
		</div>
	);
}

export default StatsTable;
