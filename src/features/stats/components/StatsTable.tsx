import {
	type ColumnDef,
	type ColumnSort,
	flexRender,
	getCoreRowModel,
	getPaginationRowModel,
	getSortedRowModel,
	type SortingState,
	useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { PHONE_QUERY, useMediaQuery } from "@/lib/useMediaQuery";
import { REVENUE_KEY } from "../constants/metrics";
import { useFirstRowAfterTurn } from "../hooks/useFirstRowAfterTurn";
import { useScrollToTop } from "../hooks/useScrollToTop";
import type { GroupKey, MetricKey, StatCell, StatRow } from "../types";
import { BLOCK_ROWS, pageInBlock } from "../utils/statsBlock";
import { StatsCards } from "./StatsCards";
import { TableMessage } from "./TableMessage";
import { TablePager } from "./TablePager";
import { TABLE_TEXT } from "./tableText";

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

type Props = {
	/** The loaded block of rows; `totalRows` counts all of them. */
	data: StatRow[];
	totalRows: number;
	/** Which request the rows answer; another one starts from the first row. */
	rowsKey: string;
	columns: ColumnDef<StatRow, StatCell>[];
	selectedMetrics: MetricKey[];
	isLoading?: boolean;
	error?: unknown;
	/** The whole range is older than the events the backend keeps: no rows means deleted. */
	allDeleted?: boolean;
	/** Asks for the rows again after an error. */
	onRetry?: () => void;
	/** Given when the shown rows are filtered. */
	onResetFilters?: () => void;
	/** «Try again» is on its way: the error row stays (with its focused button) and says so. */
	retrying?: boolean;
	/** That retry waits for the network and goes on by itself. */
	paused?: boolean;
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
	rowsKey,
	columns,
	selectedMetrics,
	isLoading = false,
	error,
	allDeleted = false,
	onRetry,
	onResetFilters,
	retrying = false,
	paused = false,
	refreshing = false,
	waiting = false,
	turningPage = false,
	pageIndex,
	pageSize,
	onPage,
	onPageSize,
}: Props) {
	const sortHintId = useId();
	// A table would show two columns there: rows are a list instead
	const isPhone = useMediaQuery(PHONE_QUERY);
	const { listRef, onTurn } = useFirstRowAfterTurn({ pageIndex, waiting });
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

	// The library sorts again only for new `data`: names that come later change the order too
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new array for new columns
	const rows = useMemo(() => [...data], [data, columns]);
	const table = useReactTable({
		data: rows,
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

	const scrollRef = useScrollToTop(
		JSON.stringify([rowsKey, pageIndex, pageSize, sorting]),
	);

	const metricIds = useMemo(
		() => new Set<string>([...selectedMetrics, REVENUE_KEY]),
		[selectedMetrics],
	);
	const numberIds = useMemo(
		() => new Set<string>([...metricIds, PRICE_COLUMN]),
		[metricIds],
	);
	/** The phone's list names only the column: numbers go from the largest, text from A. */
	const phoneSort = (id: string): ColumnSort => ({
		id,
		desc: numberIds.has(id),
	});
	// So a direction chosen in the table's header does not outlive turning the phone upright
	const [sorted] = sorting;
	if (isPhone && sorted && sorted.desc !== phoneSort(sorted.id).desc)
		setSorting([phoneSort(sorted.id)]);
	const message =
		showsMessage || isLoading || table.getRowModel().rows.length === 0 ? (
			<TableMessage
				error={error}
				failed={showsMessage}
				isLoading={isLoading}
				allDeleted={allDeleted}
				onRetry={onRetry}
				onResetFilters={onResetFilters}
				retrying={retrying}
				paused={paused}
			/>
		) : null;

	return (
		// The scrolled frame's focus is shown around the card: inside, the sticky header would cover it
		<div className="overflow-hidden rounded-card border border-border bg-surface has-[section:focus-visible]:outline-2 has-[section:focus-visible]:outline-offset-2 has-[section:focus-visible]:outline-accent">
			{!sortable && (
				<p
					id={sortHintId}
					className="border-b border-border px-3 py-2 text-xs text-muted sm:px-1.5 lg:px-3"
				>
					{TABLE_TEXT.tooManyToSort}
				</p>
			)}
			{isPhone ? (
				<section
					aria-label={TABLE_TEXT.frame}
					aria-busy={refreshing || undefined}
				>
					<StatsCards
						table={table}
						metricIds={metricIds}
						sortOf={phoneSort}
						sortable={sortable}
						sortHintId={sortHintId}
						message={message}
						listRef={listRef}
					/>
				</section>
			) : (
				<section
					ref={scrollRef}
					aria-label={TABLE_TEXT.frame}
					// Never while retrying: a busy region could hold back the alert in the error row
					aria-busy={refreshing || undefined}
					// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable table must be reachable by keyboard (WCAG 2.1.1)
					tabIndex={0}
					// `isolate`: the header's z-index counts only inside the table
					className="@container isolate scroll-fade-x max-h-[80svh] overflow-auto outline-none"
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
													"sticky top-0 z-10 border-b border-border bg-surface-2 align-top",
													isNumber ? "text-right" : "text-left",
												].join(" ")}
											>
												<div
													className={[
														"flex items-center px-1.5 py-1 lg:px-3",
														isNumber ? "justify-end" : "justify-between",
													].join(" ")}
												>
													<button
														type="button"
														aria-disabled={!sortable || undefined}
														aria-describedby={sortable ? undefined : sortHintId}
														className="flex min-h-6 min-w-6 select-none items-center gap-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded-control text-xs font-medium text-muted md:whitespace-nowrap cursor-pointer hover:text-fg aria-disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
														onClick={sortable ? sortHandler : undefined}
													>
														{flexRender(
															h.column.columnDef.header,
															h.getContext(),
														)}
														{sort === "asc" ? (
															<ArrowUp
																aria-hidden="true"
																className="size-3.5"
															/>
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
							{message ? (
								<tr>
									<td className="p-4" colSpan={columns.length}>
										{message}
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
														"whitespace-nowrap border-t border-border px-1.5 py-2.5 align-top lg:px-3 text-fg in-[tr:first-child]:border-t-0",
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
			)}

			<TablePager
				pageIndex={pageIndex}
				pageSize={pageSize}
				totalRows={showsMessage || isLoading ? 0 : totalRows}
				waiting={waiting}
				turningPage={turningPage}
				onPage={(index) => {
					onTurn(index);
					onPage(index);
				}}
				onPageSize={onPageSize}
			/>
		</div>
	);
}

export default StatsTable;
