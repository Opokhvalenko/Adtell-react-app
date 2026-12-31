import { useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { SignInAgain } from "@/features/auth/SignInAgain";
import { formatFullCount } from "@/lib/format";
import { isSessionExpired } from "@/lib/requestError";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { type StatsQuery, statsErrorMessage, statsQueryKey } from "./api";
import { Controls, ExportActions } from "./components/Controls";
import { MetricTiles } from "./components/MetricTiles";
import { PhoneFilters } from "./components/PhoneFilters";
import { SavedViewsControls } from "./components/SavedViewsControls";
import { StatsChart } from "./components/StatsChart";
import { StatsTable } from "./components/StatsTable";
import { ValueFilters } from "./components/ValueFilters";
import { METRICS } from "./constants/metrics";
import { useAdNames } from "./hooks/useAdNames";
import { useColumns } from "./hooks/useColumns";
import { useFiltersReset } from "./hooks/useFiltersReset";
import { useRowsStatus } from "./hooks/useRowsStatus";
import { useStatsExport } from "./hooks/useStatsExport";
import { useStatsRows } from "./hooks/useStatsRows";
import { useStatsView } from "./hooks/useStatsView";
import type { SavedView } from "./savedViewsApi";
import {
	countFilters,
	METRIC_KEYS,
	type MetricKey,
	type StatsTotals,
} from "./types";
import { rowsToCsv } from "./utils/csv";
import { firstFullDataDay } from "./utils/dates";
import { groupByParam, parseGroupBy } from "./utils/groupBy";
import { BLOCK_ROWS } from "./utils/statsBlock";
import { toggleMetricKey, visibleRows } from "./utils/summary";

const PAGE_TEXT = {
	title: "Statistics",
	description: "Prebid auction events from this site; days are UTC days.",
} as const;

/** Before the first answer; the tiles then show dashes. */
const NO_TOTALS: StatsTotals = {};

/** The copy or export message. `signIn`: the export found the session gone. */
type Notice = { text: string; signIn?: boolean };
const NO_NOTICE: Notice = { text: "" };
/** All metrics are requested once, so the tiles always have totals and a toggle does not refetch. */
const ALL_METRICS = [...METRIC_KEYS];

const COPY_TEXT = {
	done: "CSV copied to the clipboard.",
	part: (first: number, last: number, total: number) =>
		`Copied rows ${formatFullCount(first)}–${formatFullCount(last)} of ${formatFullCount(total)}.`,
	failed: "The clipboard is not available here.",
} as const;

/** Names the rows when the copy is not all of them: only the loaded block can be copied. */
function copiedText(copied: number, totalRows: number, block = 1): string {
	if (copied >= totalRows) return COPY_TEXT.done;
	const first = (block - 1) * BLOCK_ROWS + 1;
	return COPY_TEXT.part(first, first + copied - 1, totalRows);
}

/** The CSV export's lines; a failure reuses the page's one message per situation. */
export const EXPORT_NOTICE = {
	preparing: "Preparing the CSV…",
	done: "CSV downloaded.",
	mayBeMore: `CSV has the first ${formatFullCount(BLOCK_ROWS)} rows; there may be more.`,
	// The reason is a sentence of its own elsewhere; after the colon it goes on in lower case.
	// Every reason starts with an ordinary word (`STATS_ERROR_TEXT`), never a name
	failed: (reason: string) =>
		`CSV not downloaded: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`,
} as const;

export default function StatsPage() {
	useDocumentTitle(pageTitle(PAGE_TEXT.title));
	const { view, applied, changeView } = useStatsView();
	const { from, to, groupBy, filters, metrics: selectedMetrics } = view;
	const { resetCount, firstFilterRef, phoneButtonRef, resetFilters } =
		useFiltersReset(changeView);
	// One polite line for the copy and export messages; the latest one wins
	const [notice, setNotice] = useState<Notice>(NO_NOTICE);

	const titleRef = useRef<HTMLHeadingElement>(null);
	/**
	 * The error being retried (`null`: no retry). A refetch with no data puts the query back to
	 * «pending» with no error, so the table keeps showing this one with «Trying again…».
	 */
	const [retryingAfter, setRetryingAfter] = useState<unknown>(null);

	const {
		data,
		tableRows,
		error,
		isFetching,
		refetch,
		waiting,
		requestKey,
		rowsKey,
		isLoading,
		pageIndex,
		pageSize,
		turningPage,
		goToPage,
		setPageSize,
	} = useStatsRows({ ...applied, metrics: ALL_METRICS });
	const rows = data?.rows ?? [];
	const totalRows = data?.totalRows ?? 0;

	// `YYYY-MM-DD` strings compare as dates
	const allDeleted = applied.to < firstFullDataDay();

	const retrying = retryingAfter !== null;
	// Columns follow the grouping the shown rows have, not the one still on its way
	const rowsGroupBy = data?.groupBy ?? applied.groupBy;
	const rowGroupKeys = useMemo(() => parseGroupBy(rowsGroupBy), [rowsGroupBy]);
	const rowsFiltered = countFilters(data?.filters ?? {}) > 0;
	const adNames = useAdNames(applied.groupBy.includes("creativeId"));
	const { columns } = useColumns(rowGroupKeys, selectedMetrics, adNames);
	// The filters on screen with the shown metrics, which are always in `METRIC_KEYS` order
	// (`toggleMetricKey`, saved views), so equal choices give equal keys
	const shownQuery: StatsQuery = view;
	const filtersKey = statsQueryKey(shownQuery);
	// Quick choices are sent together, a moment after the last one
	const settling =
		filtersKey !== statsQueryKey({ ...applied, metrics: selectedMetrics });
	const failed = retrying || Boolean(error);
	// While new rows are on their way, the shown ones are not of the filters on screen
	const ready = !(isLoading || failed || waiting || settling);
	const nothingToExport = !ready || rows.length === 0;
	const rowsStatus = useRowsStatus(
		{ settling, failed, ready, isFetching },
		{ totalRows, pageIndex, pageSize },
	);
	// Only over rows already shown: the loading and error rows say their state themselves
	const refreshing = !isLoading && !failed && (settling || isFetching);

	// The request a retry belongs to; a new range, grouping, filter or block is a new request
	const requestKeyRef = useRef(requestKey);
	requestKeyRef.current = requestKey;

	// A retry of the old request must not show «Trying again…» over the new one
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on request change only
	useEffect(() => setRetryingAfter(null), [requestKey]);

	async function retryStats(): Promise<void> {
		// A second press must not restart the request. Both this guard and the button's read the
		// rendered `retrying`; the button's keeps an aria-disabled button from firing, this one
		// protects any other caller of onRetry. Kept both on purpose
		if (retrying || !error) return;
		const key = requestKeyRef.current;
		const pressed = document.activeElement;
		setRetryingAfter(error);
		try {
			const result = await refetch();
			if (requestKeyRef.current !== key) return;
			// The focused «Try again» is replaced by the rows; never pull focus from elsewhere
			const focusLeft =
				document.activeElement === pressed ||
				document.activeElement === document.body;
			if (result.isSuccess && focusLeft) titleRef.current?.focus();
		} finally {
			if (requestKeyRef.current === key) setRetryingAfter(null);
		}
	}

	// A notice about the previous filters (or shown metrics) must not stay under new ones
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on filter change only
	useEffect(() => setNotice(NO_NOTICE), [filtersKey]);

	// The filters on screen, before their debounce: an export or copy pressed under other
	// filters keeps its file or clipboard text but not its notice
	// Filters switched away and back mid-export clear «Preparing…» and still show «downloaded»:
	// the file is of the filters on screen again, so that notice is true
	const filtersKeyRef = useRef(filtersKey);
	filtersKeyRef.current = filtersKey;
	const { exportStats, exporting } = useStatsExport({
		isCurrent: (q) => filtersKeyRef.current === statsQueryKey(q),
		onDone: ({ rowLimitReached }) =>
			setNotice({
				text: rowLimitReached ? EXPORT_NOTICE.mayBeMore : EXPORT_NOTICE.done,
			}),
		onFailed: (e) =>
			setNotice({
				text: EXPORT_NOTICE.failed(statsErrorMessage(e)),
				signIn: isSessionExpired(e),
			}),
	});

	function toggleMetric(m: MetricKey) {
		changeView({ metrics: toggleMetricKey(selectedMetrics, m) });
	}
	function applyView(v: SavedView) {
		changeView({ metrics: v.metrics, groupBy: groupByParam(v.groupBy) });
	}

	const noMetrics = selectedMetrics.length === 0;
	const exportCSV = () => {
		// The aria-disabled button already ignores these presses (tested there); this guard protects
		// any other caller, as `retryStats` does. A running export is the hook's to refuse
		if (nothingToExport || noMetrics) return;
		// The rows shown: the filters on screen are the applied ones here (`nothingToExport`)
		if (exportStats(shownQuery)) setNotice({ text: EXPORT_NOTICE.preparing });
	};
	const copyCSV = async () => {
		// Clear first, so the same message is announced again on a second copy
		setNotice(NO_NOTICE);
		const pressedKey = filtersKey;
		let copied = true;
		try {
			await navigator.clipboard.writeText(
				rowsToCsv(visibleRows(rows, selectedMetrics)),
			);
		} catch {
			copied = false;
		}
		if (filtersKeyRef.current !== pressedKey) return;
		setNotice({
			text: copied
				? copiedText(rows.length, totalRows, data?.block)
				: COPY_TEXT.failed,
		});
	};

	return (
		<div className="space-y-6">
			<PageHeader
				titleRef={titleRef}
				title={PAGE_TEXT.title}
				description={PAGE_TEXT.description}
				actions={
					<ExportActions
						disabled={nothingToExport}
						noMetrics={noMetrics}
						exporting={exporting}
						onExportCSV={exportCSV}
						onCopyCSV={copyCSV}
						notice={
							// Sign in stands beside the polite line, not in it: only the message is read out
							<p data-testid="export-notice">
								<output>{notice.text}</output>
								{notice.signIn && (
									<>
										{" "}
										<SignInAgain variant="inline" />
									</>
								)}
							</p>
						}
					/>
				}
			/>

			<MetricTiles
				meta={METRICS}
				summary={data?.totals ?? NO_TOTALS}
				selected={selectedMetrics}
				toggle={toggleMetric}
				isLoading={isLoading}
				isError={failed}
				allDeleted={allDeleted}
				filtered={rowsFiltered}
			/>

			<section className="space-y-3">
				<Controls
					from={from}
					to={to}
					groupBy={groupBy}
					setRange={(newFrom, newTo) =>
						changeView({ from: newFrom, to: newTo })
					}
					setGroupBy={(keys) => changeView({ groupBy: keys })}
					updating={refreshing && !turningPage}
					savedViews={
						<SavedViewsControls
							metrics={selectedMetrics}
							groupBy={groupBy}
							onLoad={applyView}
						/>
					}
					filters={
						<PhoneFilters filters={filters} buttonRef={phoneButtonRef}>
							<ValueFilters
								filters={filters}
								onChange={(changed) => changeView({ filters: changed })}
								onReset={resetFilters}
								resetCount={resetCount}
								firstRef={firstFilterRef}
							/>
						</PhoneFilters>
					}
				/>

				<StatsChart
					from={applied.from}
					to={applied.to}
					filters={applied.filters}
					allDeleted={allDeleted}
				/>

				{/* Outside the table: a line built anew with it would not be read out */}
				<p role="status" className="sr-only">
					{rowsStatus}
				</p>
				{/* A new grouping remounts the table: old sorting would not fit it */}
				<StatsTable
					key={rowsGroupBy}
					data={tableRows}
					totalRows={totalRows}
					rowsKey={rowsKey}
					columns={columns}
					selectedMetrics={selectedMetrics}
					isLoading={isLoading}
					error={error ?? retryingAfter}
					allDeleted={allDeleted}
					onRetry={() => void retryStats()}
					onResetFilters={rowsFiltered ? resetFilters : undefined}
					retrying={retrying}
					refreshing={refreshing}
					waiting={waiting}
					turningPage={turningPage}
					pageIndex={pageIndex}
					pageSize={pageSize}
					onPage={goToPage}
					onPageSize={setPageSize}
				/>
			</section>
		</div>
	);
}
