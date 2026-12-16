import {
	CalendarDays,
	ChartLine,
	Check,
	ChevronLeft,
	ChevronRight,
	Copy,
	Download,
	LoaderCircle,
	Save,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EVENT_RETENTION_DAYS } from "@/config/analytics";
import {
	formatAbsoluteDate,
	formatDayRange,
	formatFullDate,
	formatMonthYear,
} from "@/lib/format";
import { GROUP_LABELS } from "../constants/eventNames";
import { GROUP_KEYS, type GroupKey } from "../types";
import { addDays, utcToday } from "../utils/dates";
import { groupByParam, parseGroupBy, toggleGroupKey } from "../utils/groupBy";

/** One look for every filter field on the page: date button, text input, select. */
const FIELD =
	"block h-9 w-full rounded-control border border-border bg-surface px-3 py-0 text-sm text-fg placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const FIELD_LABEL = "mb-1.5 block text-xs font-medium text-muted";
const ICON_BUTTON =
	"flex size-8 items-center justify-center rounded-control text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export type ControlsProps = {
	from: string;
	to: string;
	groupBy: string;
	setFrom: (v: string) => void;
	setTo: (v: string) => void;
	setGroupBy: (v: string) => void;

	viewName: string;
	setViewName: (v: string) => void;
	names: string[];
	onSaveView: () => void;
	onLoadView: (name: string) => void;
};

export const EXPORT_TEXT = {
	chartNeedsDay: "The chart needs Group by Day.",
	needsMetric: "Show at least one metric to export.",
} as const;

export const GROUP_TEXT = {
	legend: "Group by",
	keepOne: "Keep at least one.",
} as const;

/** The line under the filters about how long the backend keeps the events Stats reads. */
export const RETENTION_TEXT = {
	kept: `Events are kept for ${EVENT_RETENTION_DAYS} days.`,
	partial: (firstFullDay: string) =>
		`Data before ${firstFullDay} may be missing or incomplete: events are kept for ${EVENT_RETENTION_DAYS} days.`,
};

/**
 * The first UTC day with all its events: the backend deletes each event `EVENT_RETENTION_DAYS`
 * after its own time, so the day before this one is already partly gone.
 */
function firstFullDataDay(now = new Date()): string {
	return addDays(utcToday(now), -(EVENT_RETENTION_DAYS - 1));
}

type ExportActionsProps = {
	/** Nothing to export yet (loading, error or no rows). */
	disabled?: boolean;
	/** The rows have no day (not grouped by Day): a chart over time has nothing to draw. */
	noDays?: boolean;
	/** No metric tile is on: the file would get a column the table does not show. */
	noMetrics?: boolean;
	/** The CSV file is being prepared: the button stays focusable and ignores presses. */
	exporting?: boolean;
	onOpenChart: () => void;
	onExportCSV: () => void;
	onCopyCSV: () => void;
};

function parseYMD(s: string) {
	const [y, m, d] = s.split("-").map(Number);
	return new Date(y, (m || 1) - 1, d || 1);
}
/** Presets start from the current UTC day: the statistics are grouped by UTC day. */
const utcTodayAsCalendarDate = () => parseYMD(utcToday());

function toYMD(d: Date) {
	const yyyy = d.getFullYear();
	const mm = `${d.getMonth() + 1}`.padStart(2, "0");
	const dd = `${d.getDate()}`.padStart(2, "0");
	return `${yyyy}-${mm}-${dd}`;
}

function DateRangePickerLite({
	from,
	to,
	onChange,
	describedBy,
}: {
	from: string;
	to: string;
	onChange: (f: string, t: string) => void;
	/** Id of the line that explains the chosen range. */
	describedBy: string;
}) {
	const rootRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	/** The first click picks the start day, the second one the end of the range. */
	const [picking, setPicking] = useState<"start" | "end">("start");
	const labelId = useId();
	const valueId = useId();

	const [cursor, setCursor] = useState<Date>(() => parseYMD(from));
	const [start, setStart] = useState<Date>(() => parseYMD(from));
	const [end, setEnd] = useState<Date>(() => parseYMD(to));

	useEffect(() => {
		const s = parseYMD(from);
		const e = parseYMD(to);
		setStart(s);
		setEnd(e);
		setCursor(s);
	}, [from, to]);

	// Latest `discard` for the document listeners, without re-adding them on every render
	const discardRef = useRef(discard);
	useEffect(() => {
		discardRef.current = discard;
	});

	useEffect(() => {
		function onDoc(e: MouseEvent) {
			if (!open) return;
			const el = rootRef.current;
			if (el && !el.contains(e.target as Node)) discardRef.current();
		}
		function onKey(e: KeyboardEvent) {
			if (!open || e.key !== "Escape") return;
			discardRef.current();
			triggerRef.current?.focus();
		}
		document.addEventListener("mousedown", onDoc);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDoc);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);

	type Cell = { date: Date | null; key: string };

	const grid: Cell[] = useMemo(() => {
		const y = cursor.getFullYear();
		const m = cursor.getMonth();
		const first = new Date(y, m, 1);
		const startIdx = (first.getDay() + 6) % 7;
		const daysInMonth = new Date(y, m + 1, 0).getDate();
		const cells: Cell[] = [];

		for (let i = 0; i < startIdx; i++) {
			const dt = new Date(y, m, 1 - (startIdx - i));
			cells.push({ date: null, key: `lead-${dt.toDateString()}` });
		}

		for (let d = 1; d <= daysInMonth; d++) {
			const dt = new Date(y, m, d);
			cells.push({ date: dt, key: `day-${toYMD(dt)}` });
		}

		const tail = (7 - (cells.length % 7)) % 7;
		for (let i = 0; i < tail; i++) {
			const dt = new Date(y, m + 1, i + 1);
			cells.push({ date: null, key: `tail-${dt.toDateString()}` });
		}
		return cells;
	}, [cursor]);

	// The app's one date format; raw days if a value is not a real day
	const label = formatDayRange(from, to) ?? `${from} – ${to}`;

	const presets: Array<{ label: string; calc: () => [Date, Date] }> = [
		{
			label: "Today",
			calc: () => {
				const d = utcTodayAsCalendarDate();
				return [d, d];
			},
		},
		{
			label: "Yesterday",
			calc: () => {
				const d = utcTodayAsCalendarDate();
				d.setDate(d.getDate() - 1);
				return [d, d];
			},
		},
		{
			label: "Last 7 days",
			calc: () => {
				const e = utcTodayAsCalendarDate();
				const s = utcTodayAsCalendarDate();
				s.setDate(s.getDate() - 6);
				return [s, e];
			},
		},
		{
			label: "Last 14 days",
			calc: () => {
				const e = utcTodayAsCalendarDate();
				const s = utcTodayAsCalendarDate();
				s.setDate(s.getDate() - 13);
				return [s, e];
			},
		},
		{
			label: "Last 30 days",
			calc: () => {
				const e = utcTodayAsCalendarDate();
				const s = utcTodayAsCalendarDate();
				s.setDate(s.getDate() - 29);
				return [s, e];
			},
		},
		{
			label: "This Month",
			calc: () => {
				const n = utcTodayAsCalendarDate();
				const s = new Date(n.getFullYear(), n.getMonth(), 1);
				const e = new Date(n.getFullYear(), n.getMonth() + 1, 0);
				return [s, e];
			},
		},
		{
			label: "Last Month",
			calc: () => {
				const n = utcTodayAsCalendarDate();
				const s = new Date(n.getFullYear(), n.getMonth() - 1, 1);
				const e = new Date(n.getFullYear(), n.getMonth(), 0);
				return [s, e];
			},
		},
	];

	function pickDay(d: Date) {
		if (picking === "start") {
			setStart(d);
			setEnd(d);
			setPicking("end");
			return;
		}
		if (d < start) {
			setEnd(start);
			setStart(d);
		} else {
			setEnd(d);
		}
		setPicking("start");
	}

	/** Back to the applied range: used by Cancel, Escape and a click outside. */
	function discard() {
		setStart(parseYMD(from));
		setEnd(parseYMD(to));
		setCursor(parseYMD(from));
		setPicking("start");
		setOpen(false);
	}

	function applyRange(s: Date, e: Date) {
		onChange(toYMD(s), toYMD(e));
		setPicking("start");
		setOpen(false);
	}

	const isInRange = (d: Date) => d >= start && d <= end;

	return (
		<div ref={rootRef} className="relative w-full sm:w-72">
			<span id={labelId} className={FIELD_LABEL}>
				Dates (UTC)
			</span>

			<button
				type="button"
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-labelledby={`${labelId} ${valueId}`}
				aria-describedby={describedBy}
				ref={triggerRef}
				onClick={() => (open ? discard() : setOpen(true))}
				className={`${FIELD} flex items-center gap-2 text-left tabular-nums`}
			>
				<CalendarDays
					aria-hidden="true"
					className="size-4 shrink-0 text-muted"
				/>
				<span id={valueId} className="truncate">
					{label}
				</span>
			</button>

			{open && (
				<div
					role="dialog"
					aria-label="Choose date range"
					tabIndex={-1}
					className="absolute inset-x-0 z-20 mt-2 rounded-card border border-border bg-surface p-3 shadow-card sm:right-auto sm:w-80"
				>
					<div className="mb-3 flex items-center justify-between">
						<button
							type="button"
							className={ICON_BUTTON}
							onClick={() =>
								setCursor(
									new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1),
								)
							}
							aria-label="Previous month"
						>
							<ChevronLeft aria-hidden="true" className="size-4" />
						</button>
						<div className="text-sm font-semibold text-fg">
							{/* From the calendar day's own text: no zone or browser language can shift it */}
							{formatMonthYear(toYMD(cursor)) ?? toYMD(cursor)}
						</div>
						<button
							type="button"
							className={ICON_BUTTON}
							onClick={() =>
								setCursor(
									new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1),
								)
							}
							aria-label="Next month"
						>
							<ChevronRight aria-hidden="true" className="size-4" />
						</button>
					</div>

					<div className="mb-1 grid grid-cols-7 gap-1 text-center text-xs text-muted">
						{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
							<div key={d}>{d}</div>
						))}
					</div>

					<div className="grid grid-cols-7 gap-1 text-center">
						{grid.map((cell) =>
							cell.date ? (
								<button
									key={cell.key}
									type="button"
									onClick={() => pickDay(cell.date as Date)}
									aria-pressed={isInRange(cell.date as Date)}
									aria-label={
										formatFullDate(toYMD(cell.date as Date)) ??
										toYMD(cell.date as Date)
									}
									className={[
										"h-9 rounded-control text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
										isInRange(cell.date as Date)
											? "bg-accent-solid font-medium text-on-accent"
											: "text-fg hover:bg-surface-2",
									].join(" ")}
								>
									{(cell.date as Date).getDate()}
								</button>
							) : (
								<div key={cell.key} />
							),
						)}
					</div>

					<div className="mt-3 grid grid-cols-2 gap-1 border-t border-border pt-3">
						{presets.map((p) => (
							<button
								key={p.label}
								type="button"
								className="h-8 rounded-control px-2 text-left text-sm text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
								onClick={() => {
									const [s, e] = p.calc();
									applyRange(s, e);
								}}
							>
								{p.label}
							</button>
						))}
					</div>

					<div className="mt-3 flex justify-end gap-2">
						<Button size="sm" onClick={discard}>
							Cancel
						</Button>
						<Button
							variant="primary"
							size="sm"
							onClick={() => applyRange(start, end)}
						>
							Apply
						</Button>
					</div>
				</div>
			)}
		</div>
	);
}

/**
 * Group by as on/off buttons: the only place it is edited. The last pressed one stays (the
 * backend always groups by something) and says why, instead of being silently disabled.
 */
function GroupByChoice({
	groupBy,
	setGroupBy,
}: Pick<ControlsProps, "groupBy" | "setGroupBy">) {
	const hintId = useId();
	const keys = parseGroupBy(groupBy);
	const onlyOne = keys.length === 1;

	function toggle(key: GroupKey) {
		setGroupBy(groupByParam(toggleGroupKey(keys, key)));
	}

	return (
		<fieldset className="min-w-0">
			<legend className={FIELD_LABEL}>{GROUP_TEXT.legend}</legend>
			<div className="flex flex-wrap gap-2">
				{GROUP_KEYS.map((key) => {
					const pressed = keys.includes(key);
					const locked = pressed && onlyOne;
					return (
						<Button
							key={key}
							variant="toggle"
							size="sm"
							aria-pressed={pressed}
							aria-disabled={locked || undefined}
							aria-describedby={locked ? hintId : undefined}
							onClick={() => {
								if (!locked) toggle(key);
							}}
						>
							{/* Pressed is shown by a mark too, not by colour alone (WCAG 1.4.1) */}
							{pressed && <Check aria-hidden="true" className="size-4" />}
							{GROUP_LABELS[key]}
						</Button>
					);
				})}
			</div>
			{/* The line keeps its height, so the hint never moves the table */}
			<p id={hintId} className="mt-1 min-h-4 text-xs text-muted">
				{onlyOne ? GROUP_TEXT.keepOne : ""}
			</p>
		</fieldset>
	);
}

export function Controls(props: ControlsProps) {
	const {
		from,
		to,
		groupBy,
		setFrom,
		setTo,
		setGroupBy,
		viewName,
		setViewName,
		names,
		onSaveView,
		onLoadView,
	} = props;
	const retentionId = useId();
	// Read on each render: a page left open past UTC midnight catches up on the next change
	const firstFullDay = firstFullDataDay();
	// `YYYY-MM-DD` strings compare as dates
	const partial = from < firstFullDay;

	return (
		<div className="space-y-2">
			{/* Top-aligned: labels line up, and the Group by hint line hangs below without moving the fields */}
			<div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-start">
				<div className="flex flex-col gap-3 sm:flex-row sm:items-start">
					<DateRangePickerLite
						from={from}
						to={to}
						onChange={(f, t) => {
							setFrom(f);
							setTo(t);
						}}
						describedBy={retentionId}
					/>

					<GroupByChoice groupBy={groupBy} setGroupBy={setGroupBy} />
				</div>

				<div className="flex items-end gap-2 lg:ml-auto">
					<div className="flex w-full min-w-0 items-end gap-2 sm:w-auto">
						<label className="block min-w-0 flex-1 sm:w-36 sm:flex-none">
							<span className={FIELD_LABEL}>Saved views</span>
							<select
								className={`${FIELD} pr-8`}
								onChange={(e) => onLoadView(e.target.value)}
								value=""
							>
								<option value="" disabled>
									{names.length ? "Load a view" : "No views yet"}
								</option>
								{names.map((n) => (
									<option key={n} value={n}>
										{n}
									</option>
								))}
							</select>
						</label>
						<input
							aria-label="New view name"
							placeholder="View name"
							className={`${FIELD} min-w-0 flex-1 sm:w-32 sm:flex-none`}
							value={viewName}
							onChange={(e) => setViewName(e.target.value)}
						/>
						<Button size="sm" className="shrink-0" onClick={onSaveView}>
							<Save aria-hidden="true" className="size-4" />
							Save
						</Button>
					</div>
				</div>
			</div>
			<p
				id={retentionId}
				role="status"
				className={`text-xs ${partial ? "text-fg" : "text-muted"}`}
			>
				{partial
					? RETENTION_TEXT.partial(
							formatAbsoluteDate(firstFullDay) ?? firstFullDay,
						)
					: RETENTION_TEXT.kept}
			</p>
		</div>
	);
}
/** Page-level actions; they sit in the page header next to the title. */
export function ExportActions({
	disabled,
	noDays,
	noMetrics,
	exporting,
	onOpenChart,
	onExportCSV,
	onCopyCSV,
}: ExportActionsProps) {
	const reasonId = useId();
	const metricReasonId = useId();
	// Kept focusable with the reason attached, so keyboard and screen-reader users get it too
	const chartBlocked = !disabled && Boolean(noDays);
	const exportBlocked = !disabled && Boolean(noMetrics);
	// Busy keeps focus on the button (a disabled one would drop it); the press is ignored here
	const csvBlocked = exportBlocked || Boolean(exporting);
	return (
		<div className="flex flex-col sm:items-end">
			<div className="flex items-center gap-2">
				<Button
					size="sm"
					disabled={disabled}
					aria-disabled={chartBlocked || undefined}
					aria-describedby={chartBlocked ? reasonId : undefined}
					onClick={() => {
						if (!chartBlocked) onOpenChart();
					}}
				>
					<ChartLine aria-hidden="true" className="size-4" />
					Chart
				</Button>
				<Button
					size="sm"
					// Rows going away mid-export (new range, failed refetch) must not drop its focus. If they
					// are still gone when it ends, the button is disabled then and focus may fall to the
					// page; the notice line announces the result. Accepted: rare, nothing is lost
					disabled={disabled && !exporting}
					aria-disabled={csvBlocked || undefined}
					aria-busy={exporting || undefined}
					aria-describedby={exportBlocked ? metricReasonId : undefined}
					onClick={() => {
						if (!csvBlocked) onExportCSV();
					}}
					title="Download CSV"
				>
					{exporting ? (
						<LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
					) : (
						<Download aria-hidden="true" className="size-4" />
					)}
					CSV
				</Button>
				<Button
					size="icon"
					disabled={disabled}
					aria-disabled={exportBlocked || undefined}
					aria-describedby={exportBlocked ? metricReasonId : undefined}
					onClick={() => {
						if (!exportBlocked) onCopyCSV();
					}}
					title="Copy CSV to clipboard"
					aria-label="Copy CSV to clipboard"
				>
					<Copy aria-hidden="true" className="size-4" />
				</Button>
			</div>
			{/* Visible on touch too; the line keeps its height, so the header never jumps */}
			<p className="mt-1 min-h-4 text-xs text-muted">
				<span id={reasonId}>
					{chartBlocked ? EXPORT_TEXT.chartNeedsDay : ""}
				</span>
				{chartBlocked && exportBlocked ? " " : ""}
				<span id={metricReasonId}>
					{exportBlocked ? EXPORT_TEXT.needsMetric : ""}
				</span>
			</p>
		</div>
	);
}

export default Controls;
