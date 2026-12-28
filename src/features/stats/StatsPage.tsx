import { LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { SignInAgain } from "@/features/auth/SignInAgain";
import { isSessionExpired } from "@/lib/requestError";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { STATS_ROW_LIMIT, type StatsQuery, statsErrorMessage } from "./api";
import { ChartModal } from "./components/ChartModal";
import { Controls, ExportActions } from "./components/Controls";
import { MetricTiles } from "./components/MetricTiles";
import { SavedViewsControls } from "./components/SavedViewsControls";
import {
	DEFAULT_PAGE_SIZE,
	StatsTable,
	TABLE_TEXT,
} from "./components/StatsTable";
import { METRICS } from "./constants/metrics";
import { useColumns } from "./hooks/useColumns";
import { useDebouncedValue } from "./hooks/useDebouncedValue";
import { useStatsExport } from "./hooks/useStatsExport";
import { useStatsQuery } from "./hooks/useStatsQuery";
import type { SavedView } from "./savedViewsApi";
import { GROUP_KEYS, METRIC_KEYS, type MetricKey, type StatRow } from "./types";
import { rowsToCsv } from "./utils/csv";
import { addDays, utcToday } from "./utils/dates";
import { groupByParam, parseGroupBy } from "./utils/groupBy";
import { summarizeStats, toggleMetricKey, visibleRows } from "./utils/summary";

/** Today and the two days before it, in UTC days like the backend. */
const DEFAULT_RANGE_DAYS = 2;
/** Quick Group by clicks make one request, not one per click (rate limit). */
const GROUP_BY_DEBOUNCE_MS = 400;

const PAGE_TEXT = {
	title: "Statistics",
	description: "Prebid auction events from this site; days are UTC days.",
} as const;

/** Stable empty list: a new `[]` on every render would re-run the memos below. */
const NO_ROWS: StatRow[] = [];

/** The copy or export message. `signIn`: the export found the session gone. */
type Notice = { text: string; signIn?: boolean };
const NO_NOTICE: Notice = { text: "" };
/** All metrics are requested once, so the tiles always have totals and a toggle does not refetch. */
const ALL_METRICS = [...METRIC_KEYS];

const COPY_TEXT = {
	done: "CSV copied to the clipboard.",
	failed: "The clipboard is not available here.",
} as const;

/** The CSV export's lines; a failure reuses the page's one message per situation. */
export const EXPORT_NOTICE = {
	preparing: "Preparing the CSV…",
	done: "CSV downloaded.",
	mayBeMore: `CSV has the first ${STATS_ROW_LIMIT} rows; there may be more.`,
	// The reason is a sentence of its own elsewhere; after the colon it goes on in lower case.
	// Every reason starts with an ordinary word (`STATS_ERROR_TEXT`), never a name
	failed: (reason: string) =>
		`CSV not downloaded: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`,
} as const;

/** The filters a notice belongs to. Metrics are always in `METRIC_KEYS` order (`toggleMetricKey`,
 * saved views), so equal sets give equal keys. */
function statsFiltersKey(q: StatsQuery): string {
	return `${q.from}|${q.to}|${q.groupBy}|${q.metrics.join(",")}`;
}

export default function StatsPage() {
	useDocumentTitle(pageTitle(PAGE_TEXT.title));
	const [to, setTo] = useState(utcToday);
	const [from, setFrom] = useState(() =>
		addDays(utcToday(), -DEFAULT_RANGE_DAYS),
	);
	// One polite line for the copy and export messages; the latest one wins
	const [notice, setNotice] = useState<Notice>(NO_NOTICE);
	// Always canonical (`groupByParam`), so equal choices are equal strings for the query key
	const [groupBy, setGroupBy] = useState(() => groupByParam(GROUP_KEYS));
	const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
	const [selectedMetrics, setSelectedMetrics] = useState<MetricKey[]>([
		"count",
		"wins",
		"cpmAvg",
	]);
	const [chartOpen, setChartOpen] = useState(false);

	const debouncedGroupBy = useDebouncedValue(groupBy, GROUP_BY_DEBOUNCE_MS);

	const titleRef = useRef<HTMLHeadingElement>(null);
	/**
	 * The error being retried (`null`: no retry). A refetch with no data puts the query back to
	 * «pending» with no error, so the table keeps showing this one with «Trying again…».
	 */
	const [retryingAfter, setRetryingAfter] = useState<unknown>(null);

	const {
		data = NO_ROWS,
		isLoading,
		isFetching,
		error,
		refetch,
	} = useStatsQuery({
		from,
		to,
		groupBy: debouncedGroupBy,
		metrics: ALL_METRICS,
	});

	// Columns follow the grouping the rows have, not one still waiting for the debounce
	const rowGroupKeys = useMemo(
		() => parseGroupBy(debouncedGroupBy),
		[debouncedGroupBy],
	);
	const { columns } = useColumns(rowGroupKeys, selectedMetrics);
	const summary = useMemo(() => summarizeStats(data), [data]);
	// While "Group by" waits for the debounce, the rows still have the old grouping
	const nothingToExport =
		isLoading ||
		Boolean(error) ||
		data.length === 0 ||
		groupBy !== debouncedGroupBy;

	const retrying = retryingAfter !== null;
	// Only over rows already shown: the loading and error rows say their state themselves
	const refreshing =
		!isLoading &&
		!error &&
		!retrying &&
		(groupBy !== debouncedGroupBy || isFetching);

	// The request a retry belongs to; a new range or grouping is a new request
	const queryKey = `${from}|${to}|${debouncedGroupBy}`;
	const queryKeyRef = useRef(queryKey);
	queryKeyRef.current = queryKey;

	// A retry of the old request must not show «Trying again…» over the new one
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on request change only
	useEffect(() => setRetryingAfter(null), [queryKey]);

	async function retryStats(): Promise<void> {
		// A second press must not restart the request. Both this guard and the button's read the
		// rendered `retrying`; the button's keeps an aria-disabled button from firing, this one
		// protects any other caller of onRetry. Kept both on purpose
		if (retrying || !error) return;
		const key = queryKeyRef.current;
		const pressed = document.activeElement;
		setRetryingAfter(error);
		try {
			const result = await refetch();
			if (queryKeyRef.current !== key) return;
			// The focused «Try again» is replaced by the rows; never pull focus from elsewhere
			const focusLeft =
				document.activeElement === pressed ||
				document.activeElement === document.body;
			if (result.isSuccess && focusLeft) titleRef.current?.focus();
		} finally {
			if (queryKeyRef.current === key) setRetryingAfter(null);
		}
	}

	// A string, not the array: a saved view loaded with the same metrics changes nothing
	const metricsKey = selectedMetrics.join(",");

	// A notice about the previous filters (range, Group by, shown metrics) must not stay under new ones
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on filter change only
	useEffect(() => setNotice(NO_NOTICE), [from, to, groupBy, metricsKey]);

	// The filters on screen, Group by before its debounce: an export or copy pressed under other
	// filters keeps its file or clipboard text but not its notice
	// Filters switched away and back mid-export clear «Preparing…» and still show «downloaded»:
	// the file is of the filters on screen again, so that notice is true
	const filtersKey = statsFiltersKey({
		from,
		to,
		groupBy,
		metrics: selectedMetrics,
	});
	const filtersKeyRef = useRef(filtersKey);
	filtersKeyRef.current = filtersKey;
	const { exportStats, exporting } = useStatsExport({
		isCurrent: (q) => filtersKeyRef.current === statsFiltersKey(q),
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
		setSelectedMetrics((prev) => toggleMetricKey(prev, m));
	}
	function applyView(v: SavedView) {
		setSelectedMetrics(v.metrics);
		setGroupBy(groupByParam(v.groupBy));
	}

	const noMetrics = selectedMetrics.length === 0;
	const exportCSV = () => {
		// The aria-disabled button already ignores these presses (tested there); this guard protects
		// any other caller, as `retryStats` does. A running export is the hook's to refuse
		if (nothingToExport || noMetrics) return;
		// The rows shown: `groupBy` equals the debounced value here (`nothingToExport`)
		const q: StatsQuery = {
			from,
			to,
			groupBy: debouncedGroupBy,
			metrics: selectedMetrics,
		};
		if (exportStats(q)) setNotice({ text: EXPORT_NOTICE.preparing });
	};
	const copyCSV = async () => {
		// Clear first, so the same message is announced again on a second copy
		setNotice(NO_NOTICE);
		const pressedKey = filtersKey;
		let copied = true;
		try {
			await navigator.clipboard.writeText(
				rowsToCsv(visibleRows(data, selectedMetrics)),
			);
		} catch {
			copied = false;
		}
		if (filtersKeyRef.current !== pressedKey) return;
		setNotice({ text: copied ? COPY_TEXT.done : COPY_TEXT.failed });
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
						noDays={!rowGroupKeys.includes("day")}
						noMetrics={noMetrics}
						exporting={exporting}
						onOpenChart={() => setChartOpen(true)}
						onExportCSV={exportCSV}
						onCopyCSV={copyCSV}
					/>
				}
			/>

			<MetricTiles
				meta={METRICS}
				summary={summary}
				selected={selectedMetrics}
				toggle={toggleMetric}
				isLoading={isLoading}
				isError={Boolean(error)}
			/>

			<section className="space-y-3">
				<Controls
					from={from}
					to={to}
					groupBy={groupBy}
					setFrom={setFrom}
					setTo={setTo}
					setGroupBy={setGroupBy}
					savedViews={
						<SavedViewsControls
							metrics={selectedMetrics}
							groupBy={groupBy}
							onLoad={applyView}
						/>
					}
				/>

				{/* Reserved space above the rows, so both signs are seen where the rows change; two
				    lines on a phone, where the longest export notice wraps; there the text starts at the
				    top, so one line and two lines begin at the same place (e2e checks both) */}
				<div className="flex min-h-10 flex-wrap content-start items-start gap-x-4 text-sm text-muted sm:min-h-5 sm:content-normal sm:items-center">
					{/* One flex item, so Sign in follows the text inside the reserved lines; beside the
					    polite line, not in it, so only the message is read out */}
					<span data-testid="export-notice">
						<output>{notice.text}</output>
						{notice.signIn && (
							<>
								{" "}
								<SignInAgain variant="inline" />
							</>
						)}
					</span>
					{refreshing && (
						<span className="flex items-center gap-1.5">
							<LoaderCircle
								aria-hidden="true"
								className="size-4 animate-spin"
							/>
							{TABLE_TEXT.updating}
						</span>
					)}
				</div>

				{/* A new grouping remounts the table: old filters, sorting and page would not fit it */}
				<StatsTable
					key={debouncedGroupBy}
					data={data}
					columns={columns}
					selectedMetrics={selectedMetrics}
					isLoading={isLoading}
					error={error ?? retryingAfter}
					onRetry={() => void retryStats()}
					retrying={retrying}
					refreshing={refreshing}
					pageSize={pageSize}
					setPageSize={setPageSize}
				/>
			</section>

			<ChartModal
				open={chartOpen}
				onClose={() => setChartOpen(false)}
				data={data}
				metrics={selectedMetrics}
				metricMeta={METRICS}
				groupKeys={rowGroupKeys}
			/>
		</div>
	);
}
