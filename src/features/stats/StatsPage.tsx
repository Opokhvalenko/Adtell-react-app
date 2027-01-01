import { useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { SignInAgain } from "@/features/auth/SignInAgain";
import { isSessionExpired } from "@/lib/requestError";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { statsErrorMessage, statsQueryKey } from "./api";
import { Controls } from "./components/Controls";
import { ExportActions } from "./components/ExportActions";
import {
	COPY_FAILED,
	copiedText,
	EXPORT_NOTICE,
} from "./components/exportText";
import { PhoneFilters } from "./components/PhoneFilters";
import { SavedViewsControls } from "./components/SavedViewsControls";
import { StatsOverview } from "./components/StatsOverview";
import { StatsTable } from "./components/StatsTable";
import { ValueFilters } from "./components/ValueFilters";
import { useAdNames } from "./hooks/useAdNames";
import { useColumns } from "./hooks/useColumns";
import { useFiltersReset } from "./hooks/useFiltersReset";
import { useRowsStatus } from "./hooks/useRowsStatus";
import { useStatsExport } from "./hooks/useStatsExport";
import { useStatsRows } from "./hooks/useStatsRows";
import { useStatsView } from "./hooks/useStatsView";
import type { SavedView } from "./savedViewsApi";
import { countFilters, METRIC_KEYS } from "./types";
import { firstFullDataDay } from "./utils/dates";
import { groupByParam, parseGroupBy } from "./utils/groupBy";
import { statsCsv } from "./utils/statsCsv";

const PAGE_TEXT = {
	title: "Statistics",
	description: "Prebid auction events from this site; days are UTC days.",
} as const;

/** The copy or export message. `signIn`: the export found the session gone. */
type Notice = { text: string; signIn?: boolean };
const NO_NOTICE: Notice = { text: "" };
/** All metrics are requested once, so the cards always have totals and a column toggle does not refetch. */
const ALL_METRICS = [...METRIC_KEYS];

export default function StatsPage() {
	useDocumentTitle(pageTitle(PAGE_TEXT.title));
	const { view, applied, changeView } = useStatsView();
	const { from, to, groupBy, filters, metrics: selectedMetrics } = view;
	const {
		resetCount,
		firstFilterRef,
		phoneButtonRef,
		clearFilters,
		resetFilters,
	} = useFiltersReset(changeView);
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
		isPaused,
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
	const filtersKey = statsQueryKey(view);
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
	// A turned page says so beside the pager
	const updating = refreshing && !turningPage;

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
		isCurrent: (key) => filtersKeyRef.current === key,
		onDone: ({ rows: saved, totalRows: total }) =>
			setNotice({
				text:
					saved.length < total
						? EXPORT_NOTICE.part(saved.length, total)
						: EXPORT_NOTICE.done,
			}),
		onFailed: (e) =>
			setNotice({
				text: EXPORT_NOTICE.failed(statsErrorMessage(e)),
				signIn: isSessionExpired(e),
			}),
	});

	// The pressed buttons above the cards go away with the filters
	function showAllAds() {
		changeView({ filters: { creativeId: undefined } });
		titleRef.current?.focus();
	}
	function resetFromTop() {
		clearFilters();
		titleRef.current?.focus();
	}
	function applyView(v: SavedView) {
		changeView({ metrics: v.metrics, groupBy: groupByParam(v.groupBy) });
	}

	// The columns of the table, for the file and for Copy
	const csvView = {
		groupKeys: rowGroupKeys,
		metrics: selectedMetrics,
		adNames,
	};
	const exportCSV = () => {
		// The aria-disabled button already ignores these presses (tested there); this guard protects
		// any other caller, as `retryStats` does. A running export is the hook's to refuse
		if (nothingToExport) return;
		// The rows shown: the filters on screen are the applied ones here (`nothingToExport`)
		const query = { ...applied, metrics: ALL_METRICS };
		const shown = { view: csvView, totalRows, shownKey: filtersKey };
		if (exportStats({ query, ...shown }))
			setNotice({ text: EXPORT_NOTICE.preparing });
	};
	const copyCSV = async () => {
		// Clear first, so the same message is announced again on a second copy
		setNotice(NO_NOTICE);
		const pressedKey = filtersKey;
		let copied = true;
		try {
			await navigator.clipboard.writeText(statsCsv(rows, csvView));
		} catch {
			copied = false;
		}
		if (filtersKeyRef.current !== pressedKey) return;
		setNotice({
			text: copied
				? copiedText(rows.length, totalRows, data?.block)
				: COPY_FAILED,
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
						exporting={exporting}
						onExportCSV={exportCSV}
						onCopyCSV={copyCSV}
					/>
				}
				note={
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

			<StatsOverview
				dates={{ from, to }}
				applied={applied}
				onDates={(newFrom, newTo) => changeView({ from: newFrom, to: newTo })}
				data={data}
				isLoading={isLoading}
				failure={
					failed
						? {
								expired: isSessionExpired(error),
								retrying,
								paused: isPaused,
								onRetry: () => void retryStats(),
							}
						: undefined
				}
				allDeleted={allDeleted}
				updating={updating}
				onResetFilters={resetFromTop}
				onShowAllAds={showAllAds}
			/>

			<section className="space-y-3">
				<Controls
					groupBy={groupBy}
					setGroupBy={(keys) => changeView({ groupBy: keys })}
					metrics={selectedMetrics}
					setMetrics={(metrics) => changeView({ metrics })}
					updating={updating}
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
					paused={isPaused}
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
