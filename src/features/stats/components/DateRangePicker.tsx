import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { formatDayRange, formatFullDate, formatMonthYear } from "@/lib/format";
import { utcToday } from "../utils/dates";
import { FIELD, FIELD_LABEL } from "./fieldStyles";

export const DATE_RANGE_TEXT = {
	label: "Dates (UTC)",
	dialog: "Choose date range",
	previousMonth: "Previous month",
	nextMonth: "Next month",
	/** Monday first, like the grid. */
	weekdays: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
	today: "Today",
	yesterday: "Yesterday",
	last7: "Last 7 days",
	last14: "Last 14 days",
	last30: "Last 30 days",
	thisMonth: "This Month",
	lastMonth: "Last Month",
	cancel: "Cancel",
	apply: "Apply",
} as const;

const ICON_BUTTON =
	"flex size-8 pointer-coarse:size-11 items-center justify-center rounded-control text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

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

/** A day of the shown month, or an empty cell before the 1st or after the last day. */
type Cell = { key: string; date: Date } | { key: string; date: null };

function DayCell({
	date,
	inRange,
	onPick,
}: {
	date: Date;
	inRange: boolean;
	onPick: (d: Date) => void;
}) {
	return (
		<button
			type="button"
			onClick={() => onPick(date)}
			aria-pressed={inRange}
			aria-label={formatFullDate(toYMD(date)) ?? toYMD(date)}
			className={[
				"h-9 pointer-coarse:h-11 rounded-control text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
				inRange
					? "bg-accent-solid font-medium text-on-accent"
					: "text-fg hover:bg-surface-2",
			].join(" ")}
		>
			{date.getDate()}
		</button>
	);
}

export function DateRangePicker({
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
			if (el && e.target instanceof Node && !el.contains(e.target))
				discardRef.current();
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
			label: DATE_RANGE_TEXT.today,
			calc: () => {
				const d = utcTodayAsCalendarDate();
				return [d, d];
			},
		},
		{
			label: DATE_RANGE_TEXT.yesterday,
			calc: () => {
				const d = utcTodayAsCalendarDate();
				d.setDate(d.getDate() - 1);
				return [d, d];
			},
		},
		{
			label: DATE_RANGE_TEXT.last7,
			calc: () => {
				const e = utcTodayAsCalendarDate();
				const s = utcTodayAsCalendarDate();
				s.setDate(s.getDate() - 6);
				return [s, e];
			},
		},
		{
			label: DATE_RANGE_TEXT.last14,
			calc: () => {
				const e = utcTodayAsCalendarDate();
				const s = utcTodayAsCalendarDate();
				s.setDate(s.getDate() - 13);
				return [s, e];
			},
		},
		{
			label: DATE_RANGE_TEXT.last30,
			calc: () => {
				const e = utcTodayAsCalendarDate();
				const s = utcTodayAsCalendarDate();
				s.setDate(s.getDate() - 29);
				return [s, e];
			},
		},
		{
			label: DATE_RANGE_TEXT.thisMonth,
			calc: () => {
				const n = utcTodayAsCalendarDate();
				const s = new Date(n.getFullYear(), n.getMonth(), 1);
				const e = new Date(n.getFullYear(), n.getMonth() + 1, 0);
				return [s, e];
			},
		},
		{
			label: DATE_RANGE_TEXT.lastMonth,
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

	/**
	 * Back to the applied range: used by Cancel, Escape and a click outside. It leaves focus alone,
	 * because a click outside gives it to what was clicked.
	 */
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
		// The pressed button goes away with the calendar, and focus would fall to the body
		triggerRef.current?.focus();
	}

	function cancel() {
		discard();
		triggerRef.current?.focus();
	}

	const isInRange = (d: Date) => d >= start && d <= end;

	return (
		<div ref={rootRef} className="relative w-full sm:w-72">
			<span id={labelId} className={FIELD_LABEL}>
				{DATE_RANGE_TEXT.label}
			</span>

			<button
				type="button"
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-labelledby={`${labelId} ${valueId}`}
				aria-describedby={describedBy}
				ref={triggerRef}
				onClick={() => (open ? discard() : setOpen(true))}
				// The margin keeps it below the sticky page header when focus scrolls back to it
				className={`${FIELD} flex scroll-mt-24 items-center gap-2 text-left tabular-nums`}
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
					aria-label={DATE_RANGE_TEXT.dialog}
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
							aria-label={DATE_RANGE_TEXT.previousMonth}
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
							aria-label={DATE_RANGE_TEXT.nextMonth}
						>
							<ChevronRight aria-hidden="true" className="size-4" />
						</button>
					</div>

					<div className="mb-1 grid grid-cols-7 gap-1 text-center text-xs text-muted">
						{DATE_RANGE_TEXT.weekdays.map((d) => (
							<div key={d}>{d}</div>
						))}
					</div>

					<div className="grid grid-cols-7 gap-1 text-center">
						{grid.map((cell) =>
							cell.date ? (
								<DayCell
									key={cell.key}
									date={cell.date}
									inRange={isInRange(cell.date)}
									onPick={pickDay}
								/>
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
								className="h-8 pointer-coarse:h-11 rounded-control px-2 text-left text-sm text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
						<Button size="sm" onClick={cancel}>
							{DATE_RANGE_TEXT.cancel}
						</Button>
						<Button
							variant="primary"
							size="sm"
							onClick={() => applyRange(start, end)}
						>
							{DATE_RANGE_TEXT.apply}
						</Button>
					</div>
				</div>
			)}
		</div>
	);
}
