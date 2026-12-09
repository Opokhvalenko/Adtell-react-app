import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { ChartModal } from "./components/ChartModal";
import { Controls, ExportActions } from "./components/Controls";
import { MetricTiles } from "./components/MetricTiles";
import { StatsTable } from "./components/StatsTable";
import { METRICS } from "./constants/metrics";
import { useColumns } from "./hooks/useColumns";
import { useDebouncedValue } from "./hooks/useDebouncedValue";
import { useStatsQuery } from "./hooks/useStatsQuery";
import { METRIC_KEYS, type MetricKey, type StatRow } from "./types";
import { useSavedViews } from "./useSavedViews";
import { rowsToCsv } from "./utils/csv";
import { addDays, utcToday } from "./utils/dates";
import { summarizeStats, toggleMetricKey, visibleRows } from "./utils/summary";

/** Today and the two days before it, in UTC days like the backend. */
const DEFAULT_RANGE_DAYS = 2;
/** "Group by" is free text: request once typing pauses, not on every key (rate limit). */
const GROUP_BY_DEBOUNCE_MS = 400;

const PAGE_TEXT = {
	title: "Statistics",
	description: "Prebid auction events from this site, grouped by UTC day.",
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
	const [groupBy, setGroupBy] = useState("day,event,adapter");
	const [selectedMetrics, setSelectedMetrics] = useState<MetricKey[]>([
		"count",
		"wins",
		"cpmAvg",
	]);
	const [chartOpen, setChartOpen] = useState(false);

	const debouncedGroupBy = useDebouncedValue(groupBy, GROUP_BY_DEBOUNCE_MS);

	const { names, saveView, getView } = useSavedViews();
	const [viewName, setViewName] = useState("");

	const {
		data = NO_ROWS,
		isLoading,
		error,
	} = useStatsQuery({
		from,
		to,
		groupBy: debouncedGroupBy,
		metrics: ALL_METRICS,
	});

	const { columns } = useColumns(selectedMetrics);
	const summary = useMemo(() => summarizeStats(data), [data]);
	// While "Group by" waits for the debounce, the rows still have the old grouping
	const nothingToExport =
		isLoading ||
		Boolean(error) ||
		data.length === 0 ||
		groupBy !== debouncedGroupBy;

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
		setGroupBy(v.groupBy);
		setViewName(v.name);
	}

	const exportCSV = () => {
		const csv = rowsToCsv(visibleRows(data, selectedMetrics));
		const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `stats_${from}_${to}.csv`;
		a.click();
		// Safari and Firefox may still be reading the blob right after click()
		setTimeout(() => URL.revokeObjectURL(url), 0);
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
				title={PAGE_TEXT.title}
				description={PAGE_TEXT.description}
				actions={
					<ExportActions
						disabled={nothingToExport}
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

				<output className="block min-h-5 text-sm text-muted">
					{copyNotice}
				</output>

				<StatsTable
					data={data}
					columns={columns}
					selectedMetrics={selectedMetrics}
					isLoading={isLoading}
					error={error}
				/>
			</section>

			<ChartModal
				open={chartOpen}
				onClose={() => setChartOpen(false)}
				data={data}
				metrics={selectedMetrics}
				metricMeta={METRICS}
			/>
		</div>
	);
}
