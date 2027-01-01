import { useId, useMemo } from "react";
import { Button } from "@/components/ui/Button";
import { SignInAgain } from "@/features/auth/SignInAgain";
import { cn } from "@/lib/cn";
import { formatAbsoluteDate, formatDayMonth } from "@/lib/format";
import { isSessionExpired } from "@/lib/requestError";
import { useRetryFocus } from "@/lib/useRetryFocus";
import {
	CHART_METRICS,
	daysQuery,
	statsErrorMessage,
	statsQueryKey,
} from "../api";
import { METRICS } from "../constants/metrics";
import { useStatsDays } from "../hooks/useStatsDays";
import { countFilters, type StatsFilters } from "../types";
import { type ChartDay, chartDays } from "../utils/chartDays";
import { utcToday } from "../utils/dates";
import { CHART_TEXT, SERIES_COLORS } from "./chartText";
import { RETENTION_TEXT } from "./DatesChoice";
import { FILTER_TEXT } from "./filterText";

/** The same height in every state, so the table below never moves. */
const BOX =
	"relative flex h-[27rem] flex-col gap-3 rounded-card border border-border bg-surface p-4";

function Legend() {
	return (
		<div className="flex flex-wrap gap-x-4 text-xs text-muted">
			{CHART_METRICS.map((key) => (
				<span key={key} className="flex items-center gap-1.5">
					<span
						aria-hidden="true"
						className="size-2.5 rounded-sm"
						style={{ background: SERIES_COLORS[key] }}
					/>
					{METRICS[key].label}
				</span>
			))}
		</div>
	);
}

/** Names the lighter bars; the line keeps its height when no day is incomplete. */
function IncompleteDays({ days }: { days: ChartDay[] }) {
	return (
		<p className="flex min-h-4 flex-wrap gap-x-4 text-xs text-muted">
			{days.map(
				({ day, part }) =>
					part && (
						<span key={day}>
							{CHART_TEXT.dayNotes[part](formatDayMonth(day) ?? day)}
						</span>
					),
			)}
		</p>
	);
}

/** The numbers of the bars for a screen reader, one line per day. */
function DayList({ days }: { days: ChartDay[] }) {
	return (
		<ul className="sr-only">
			{days.map(({ day, part, ...numbers }) => (
				<li key={day}>
					{formatAbsoluteDate(day) ?? day}
					{part && `, ${CHART_TEXT.parts[part]}`}:{" "}
					{CHART_METRICS.map(
						(key) => `${METRICS[key].label} ${METRICS[key].fmt(numbers[key])}`,
					).join(", ")}
				</li>
			))}
		</ul>
	);
}

type Props = {
	from: string;
	to: string;
	filters: StatsFilters;
	/** The whole range is older than the events the backend keeps. */
	allDeleted: boolean;
};

/** Events, wins and eCPM of the filters on screen by day; Group by and paging do not change it. */
export function StatsChart({ from, to, filters, allDeleted }: Props) {
	const titleId = useId();
	const asked = daysQuery({ from, to, filters });
	const query = useStatsDays(asked);
	const { titleRef, showError, retrying, error, retry } = useRetryFocus(
		query,
		statsQueryKey(asked),
	);
	const { data, DayBars, waiting } = query;
	const days = useMemo(
		() =>
			data?.rows.length
				? chartDays(data.rows, data.from, data.to, utcToday())
				: [],
		[data],
	);

	const noEvents =
		countFilters(filters) > 0 ? FILTER_TEXT.noMatch : CHART_TEXT.empty;
	const emptyText = allDeleted ? RETENTION_TEXT.deleted : noEvents;

	function body() {
		if (showError)
			return (
				<ChartError
					error={error}
					notDrawn={query.notDrawn}
					retrying={retrying}
					onRetry={retry}
				/>
			);
		// Bars of the earlier filters stay meanwhile; «No events» would pass for the new answer
		if (!data || (waiting && days.length === 0))
			return <p className="text-sm text-muted">{CHART_TEXT.loading}</p>;
		if (!DayBars || days.length === 0)
			return <p className="text-sm text-muted">{emptyText}</p>;
		return (
			<>
				<div className={cn("min-h-0 flex-1", waiting && "opacity-60")}>
					<DayBars days={days} />
				</div>
				{!data.isComplete && (
					<p className="text-xs text-fg">{CHART_TEXT.incomplete}</p>
				)}
				<IncompleteDays days={days} />
				<DayList days={days} />
			</>
		);
	}

	return (
		<section
			aria-labelledby={titleId}
			aria-busy={waiting || undefined}
			className={BOX}
		>
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
				<h2
					id={titleId}
					ref={titleRef}
					tabIndex={-1}
					className="text-base font-semibold text-fg outline-none"
				>
					{CHART_TEXT.title}
				</h2>
				<Legend />
			</div>
			{body()}
		</section>
	);
}

function ChartError({
	error,
	notDrawn,
	retrying,
	onRetry,
}: {
	error: unknown;
	notDrawn: boolean;
	retrying: boolean;
	onRetry: () => void;
}) {
	const message = notDrawn ? CHART_TEXT.notLoaded : statsErrorMessage(error);
	return (
		<div className="flex flex-wrap items-center gap-3 text-sm">
			<span role="alert" className={retrying ? "text-muted" : "text-danger"}>
				{retrying ? CHART_TEXT.retrying : message}
			</span>
			{!retrying && isSessionExpired(error) ? (
				<SignInAgain />
			) : (
				<Button
					size="sm"
					aria-disabled={retrying || undefined}
					onClick={() => {
						if (!retrying) onRetry();
					}}
				>
					{CHART_TEXT.retry}
				</Button>
			)}
		</div>
	);
}
