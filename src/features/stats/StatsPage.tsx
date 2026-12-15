import { LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { downloadBlob } from "@/lib/download";
import { ChartModal } from "./components/ChartModal";
import { Controls, ExportActions } from "./components/Controls";
import { MetricTiles } from "./components/MetricTiles";
import {
	DEFAULT_PAGE_SIZE,
	StatsTable,
	TABLE_TEXT,
} from "./components/StatsTable";
import { METRICS } from "./constants/metrics";
import { useColumns } from "./hooks/useColumns";
import { useDebouncedValue } from "./hooks/useDebouncedValue";
import { useStatsQuery } from "./hooks/useStatsQuery";
import { GROUP_KEYS, METRIC_KEYS, type MetricKey, type StatRow } from "./types";
import { useSavedViews } from "./useSavedViews";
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
	defaultViewName: "Default",
} as const;

/** Stable empty list: a new `[]` on every render would re-run the memos below. */
const NO_ROWS: StatRow[] = [];
/** All metrics are requested once, so the tiles always have totals and a toggle does not refetch. */
const ALL_METRICS = [...METRIC_KEYS];

const COPY_TEXT = {
	done: "CSV copied to the clipboard.",
	failed: "The clipboard is not available here.",
} as const;

export default function StatsPage() {
	const [to, setTo] = useState(utcToday);
	const [from, setFrom] = useState(() =>
		addDays(utcToday(), -DEFAULT_RANGE_DAYS),
	);
	const [copyNotice, setCopyNotice] = useState("");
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

	const { names, saveView, getView } = useSavedViews();
	const [viewName, setViewName] = useState("");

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

	// A notice about the previous range must not stay under a new one
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on filter change only
	useEffect(() => setCopyNotice(""), [from, to, groupBy]);

	function toggleMetric(m: MetricKey) {
		setSelectedMetrics((prev) => toggleMetricKey(prev, m));
	}
	function onSaveView() {
		const name = viewName.trim() || PAGE_TEXT.defaultViewName;
		saveView({ name, metrics: selectedMetrics, groupBy });
	}
	function onLoadView(name: string) {
		const v = getView(name);
		if (!v) return;
		setSelectedMetrics(v.metrics);
		setGroupBy(groupByParam(parseGroupBy(v.groupBy)));
		setViewName(v.name);
	}

	const exportCSV = () => {
		const csv = rowsToCsv(visibleRows(data, selectedMetrics));
		const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
		downloadBlob(blob, `stats_${from}_${to}.csv`);
	};
	const copyCSV = async () => {
		// Clear first, so the same message is announced again on a second copy
		setCopyNotice("");
		try {
			await navigator.clipboard.writeText(
				rowsToCsv(visibleRows(data, selectedMetrics)),
			);
			setCopyNotice(COPY_TEXT.done);
		} catch {
			setCopyNotice(COPY_TEXT.failed);
		}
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
					viewName={viewName}
					setViewName={setViewName}
					names={names}
					onSaveView={onSaveView}
					onLoadView={onLoadView}
				/>

				{/* One reserved line above the rows, so both signs are seen where the rows change */}
				<div className="flex min-h-5 flex-wrap items-center gap-x-4 text-sm text-muted">
					<output>{copyNotice}</output>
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
