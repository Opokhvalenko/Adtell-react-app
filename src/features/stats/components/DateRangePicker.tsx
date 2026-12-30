import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { formatDayRange, formatFullDate, formatMonthYear } from "@/lib/format";
import { addDays, firstFullDataDay, utcToday } from "../utils/dates";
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
	cancel: "Cancel",
	apply: "Apply",
} as const;

/** Both ends are `YYYY-MM-DD` UTC days, which compare as dates. */
type Range = { from: string; to: string };

const PRESETS = [
	{ label: DATE_RANGE_TEXT.today, from: 0, to: 0 },
	{ label: DATE_RANGE_TEXT.yesterday, from: -1, to: -1 },
	{ label: DATE_RANGE_TEXT.last7, from: -6, to: 0 },
];

const monthOf = (day: string) => day.slice(0, 7);
const firstDayOf = (month: string) => `${month}-01`;
const previousMonth = (month: string) =>
	monthOf(addDays(firstDayOf(month), -1));
const nextMonth = (month: string) => monthOf(addDays(firstDayOf(month), 31));

/** The range if each of its days still has all its events; other days cannot be chosen. */
function offered(range: Range | null): Range | null {
	const fits =
		range && range.from >= firstFullDataDay() && range.to <= utcToday();
	return fits ? range : null;
}

/** The month an opened calendar shows. */
const startMonth = (range: Range) =>
	monthOf(offered(range)?.from ?? utcToday());

/** The days of a month and how many cells stand empty before the 1st, Monday first. */
function monthGrid(month: string): { empty: number; days: string[] } {
	const first = firstDayOf(month);
	const days: string[] = [];
	for (let day = first; monthOf(day) === month; day = addDays(day, 1))
		days.push(day);
	return { empty: (new Date(first).getUTCDay() + 6) % 7, days };
}

function MonthArrow({
	label,
	Icon,
	off,
	onPress,
}: {
	label: string;
	Icon: typeof ChevronLeft;
	off: boolean;
	onPress: () => void;
}) {
	return (
		<button
			type="button"
			// Not `disabled`: the last month is reached with this button, and it keeps the focus
			aria-disabled={off || undefined}
			onClick={() => {
				if (!off) onPress();
			}}
			aria-label={label}
			className="flex size-8 pointer-coarse:size-11 items-center justify-center rounded-control text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent"
		>
			<Icon aria-hidden="true" className="size-4" />
		</button>
	);
}

/** The month on screen with an arrow to each side; only months with an offered day. */
function MonthBar({
	month,
	onMonth,
}: {
	month: string;
	onMonth: (month: string) => void;
}) {
	const first = firstDayOf(month);
	return (
		<div className="mb-3 flex items-center justify-between">
			<MonthArrow
				label={DATE_RANGE_TEXT.previousMonth}
				Icon={ChevronLeft}
				off={month <= monthOf(firstFullDataDay())}
				onPress={() => onMonth(previousMonth(month))}
			/>
			<div className="text-sm font-semibold text-fg">
				{/* From the calendar day's own text: no zone or browser language can shift it */}
				{formatMonthYear(first) ?? month}
			</div>
			<MonthArrow
				label={DATE_RANGE_TEXT.nextMonth}
				Icon={ChevronRight}
				off={month >= monthOf(utcToday())}
				onPress={() => onMonth(nextMonth(month))}
			/>
		</div>
	);
}

function DayCell({
	day,
	inRange,
	onPick,
}: {
	day: string;
	inRange: boolean;
	onPick: (day: string) => void;
}) {
	return (
		<button
			type="button"
			onClick={() => onPick(day)}
			disabled={!offered({ from: day, to: day })}
			aria-pressed={inRange}
			aria-label={formatFullDate(day) ?? day}
			className={[
				"h-9 pointer-coarse:h-11 rounded-control text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40",
				inRange
					? "bg-accent-solid font-medium text-on-accent"
					: "text-fg enabled:hover:bg-surface-2",
			].join(" ")}
		>
			{Number(day.slice(8))}
		</button>
	);
}

function MonthDays({
	month,
	chosen,
	onPick,
}: {
	month: string;
	chosen: Range | null;
	onPick: (day: string) => void;
}) {
	const { empty, days } = monthGrid(month);
	return (
		<>
			<div className="mb-1 grid grid-cols-7 gap-1 text-center text-xs text-muted">
				{DATE_RANGE_TEXT.weekdays.map((d) => (
					<div key={d}>{d}</div>
				))}
			</div>
			<div className="grid grid-cols-7 gap-1 text-center">
				{DATE_RANGE_TEXT.weekdays.slice(0, empty).map((d) => (
					<div key={d} />
				))}
				{days.map((day) => (
					<DayCell
						key={day}
						day={day}
						inRange={chosen !== null && day >= chosen.from && day <= chosen.to}
						onPick={onPick}
					/>
				))}
			</div>
		</>
	);
}

/** The open calendar. It starts from the applied range and forgets its own choice when closed. */
function Calendar({
	from,
	to,
	onApply,
	onCancel,
}: Range & { onApply: (range: Range) => void; onCancel: () => void }) {
	const ref = useRef<HTMLDivElement>(null);
	const [draft, setDraft] = useState<Range | null>({ from, to });
	/** The first click picks the start day, the second one the end of the range. */
	const [pickingEnd, setPickingEnd] = useState(false);
	// Checked on each render: past UTC midnight the first day of a choice may be gone
	const chosen = offered(draft);
	const [month, setMonth] = useState(() => startMonth({ from, to }));

	// The browser's Back changes the applied range under an open calendar
	useEffect(() => {
		setDraft({ from, to });
		setPickingEnd(false);
		setMonth(startMonth({ from, to }));
	}, [from, to]);

	// Just far enough to show «Apply» too; nothing moves when the calendar already fits
	useLayoutEffect(() => {
		ref.current?.scrollIntoView({ block: "nearest" });
	}, []);

	function pickDay(day: string) {
		const start = offered(draft)?.from;
		if (!pickingEnd || !start) {
			setDraft({ from: day, to: day });
			setPickingEnd(true);
			return;
		}
		setDraft(day < start ? { from: day, to: start } : { from: start, to: day });
		setPickingEnd(false);
	}

	/** Checked at the press too: the day may have changed since the calendar was drawn. */
	function apply() {
		const range = offered(draft);
		if (range) onApply(range);
		else setDraft(null);
	}

	return (
		<div
			ref={ref}
			role="dialog"
			aria-label={DATE_RANGE_TEXT.dialog}
			tabIndex={-1}
			// The margins keep it off the sticky page header and the screen's edge; a lower screen
			// scrolls the calendar inside itself
			className="absolute inset-x-0 z-20 mt-2 max-h-[calc(100dvh-4.5rem)] scroll-mt-16 scroll-mb-2 overflow-y-auto rounded-card border border-border bg-surface p-3 shadow-card sm:right-auto sm:w-80"
		>
			<MonthBar month={month} onMonth={setMonth} />
			<MonthDays month={month} chosen={chosen} onPick={pickDay} />

			<div className="mt-3 flex flex-wrap gap-1 border-t border-border pt-3">
				{PRESETS.map((preset) => (
					<button
						key={preset.label}
						type="button"
						className="h-8 pointer-coarse:h-11 rounded-control px-2 text-sm text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
						onClick={() => {
							const today = utcToday();
							onApply({
								from: addDays(today, preset.from),
								to: addDays(today, preset.to),
							});
						}}
					>
						{preset.label}
					</button>
				))}
			</div>

			<div className="mt-3 flex justify-end gap-2">
				<Button size="sm" onClick={onCancel}>
					{DATE_RANGE_TEXT.cancel}
				</Button>
				<Button variant="primary" size="sm" disabled={!chosen} onClick={apply}>
					{DATE_RANGE_TEXT.apply}
				</Button>
			</div>
		</div>
	);
}

/** Focus alone may leave the button behind the sticky header that opening scrolled it under. */
function focusInView(button: HTMLButtonElement | null) {
	button?.focus();
	button?.scrollIntoView({ block: "nearest" });
}

export function DateRangePicker({
	from,
	to,
	onChange,
	describedBy,
}: Range & {
	onChange: (f: string, t: string) => void;
	/** Id of the line that explains the chosen range. */
	describedBy: string;
}) {
	const rootRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const labelId = useId();
	const valueId = useId();

	/** The pressed button goes away with the calendar, and focus would fall to the body. */
	function closeToTrigger() {
		setOpen(false);
		focusInView(triggerRef.current);
	}

	useEffect(() => {
		if (!open) return;
		// A click outside closes it and leaves the focus alone: it goes to what was clicked
		function onDoc(e: MouseEvent) {
			const el = rootRef.current;
			if (el && e.target instanceof Node && !el.contains(e.target))
				setOpen(false);
		}
		function onKey(e: KeyboardEvent) {
			if (e.key !== "Escape") return;
			setOpen(false);
			focusInView(triggerRef.current);
		}
		document.addEventListener("mousedown", onDoc);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDoc);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);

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
				onClick={() => setOpen(!open)}
				// The margin keeps it below the sticky page header when it is scrolled back to
				className={`${FIELD} flex scroll-mt-24 items-center gap-2 text-left tabular-nums`}
			>
				<CalendarDays
					aria-hidden="true"
					className="size-4 shrink-0 text-muted"
				/>
				<span id={valueId} className="truncate">
					{/* The app's one date format; raw days if a value is not a real day */}
					{formatDayRange(from, to) ?? `${from} – ${to}`}
				</span>
			</button>

			{open && (
				<Calendar
					from={from}
					to={to}
					onApply={(range) => {
						onChange(range.from, range.to);
						closeToTrigger();
					}}
					onCancel={closeToTrigger}
				/>
			)}
		</div>
	);
}
