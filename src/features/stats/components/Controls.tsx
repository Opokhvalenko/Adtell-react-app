import { Check, Copy, Download, LoaderCircle } from "lucide-react";
import { type ReactNode, useId } from "react";
import { Button } from "@/components/ui/Button";
import { EVENT_RETENTION_DAYS } from "@/config/analytics";
import { formatAbsoluteDate } from "@/lib/format";
import { GROUP_LABELS } from "../constants/eventNames";
import { GROUP_KEYS, type GroupKey } from "../types";
import { firstFullDataDay } from "../utils/dates";
import { groupByParam, parseGroupBy, toggleGroupKey } from "../utils/groupBy";
import { DateRangePicker } from "./DateRangePicker";
import { FIELD_LABEL } from "./fieldStyles";
import { UpdatingSign } from "./UpdatingSign";

export type ControlsProps = {
	from: string;
	to: string;
	groupBy: string;
	setFrom: (v: string) => void;
	setTo: (v: string) => void;
	setGroupBy: (v: string) => void;
	/** New rows for these filters are on their way: said right under Group by. */
	updating?: boolean;
	/** The saved-views block and the filter fields; the page owns them, Controls only places them. */
	savedViews: ReactNode;
	filters: ReactNode;
};

export const EXPORT_TEXT = {
	needsMetric: "Show at least one metric to export.",
} as const;

export const GROUP_TEXT = {
	legend: "Group by",
	keepOne: "Keep at least one.",
} as const;

/** How long the backend keeps the events Stats reads: the line under the filters, the empty states. */
export const RETENTION_TEXT = {
	kept: `Events are kept for ${EVENT_RETENTION_DAYS} days.`,
	partial: (firstFullDay: string) =>
		`Data before ${firstFullDay} may be missing or incomplete: events are kept for ${EVENT_RETENTION_DAYS} days.`,
	deleted: `The events of these dates are already deleted: they are kept for ${EVENT_RETENTION_DAYS} days.`,
};

type ExportActionsProps = {
	/** Nothing to export yet (loading, error or no rows). */
	disabled?: boolean;
	/** No metric tile is on: the file would get a column the table does not show. */
	noMetrics?: boolean;
	/** The CSV file is being prepared: the button stays focusable and ignores presses. */
	exporting?: boolean;
	onExportCSV: () => void;
	onCopyCSV: () => void;
	/** What the last export or copy came to; it stands under the buttons. */
	notice?: ReactNode;
};

/**
 * Group by as on/off buttons: the only place it is edited. The last pressed one stays (the
 * backend always groups by something) and says why, instead of being silently disabled.
 */
function GroupByChoice({
	groupBy,
	setGroupBy,
	updating,
}: Pick<ControlsProps, "groupBy" | "setGroupBy" | "updating">) {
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
			{/* The line keeps its height, so neither text moves the table */}
			<div className="mt-1 flex min-h-5 items-center gap-x-3 text-xs text-muted">
				<span id={hintId}>{onlyOne ? GROUP_TEXT.keepOne : ""}</span>
				{updating && <UpdatingSign />}
			</div>
		</fieldset>
	);
}

export function Controls(props: ControlsProps) {
	const { from, to, groupBy, setFrom, setTo, setGroupBy } = props;
	const { updating, savedViews, filters } = props;
	const retentionId = useId();
	// Read on each render: a page left open past UTC midnight catches up on the next change
	const firstFullDay = firstFullDataDay();
	// `YYYY-MM-DD` strings compare as dates
	const partial = from < firstFullDay;

	return (
		<div className="space-y-3">
			{/* From `lg` the dates stand beside the saved views; labels line up at the top */}
			<div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-6">
				{savedViews}
				<div className="min-w-0">
					<DateRangePicker
						from={from}
						to={to}
						onChange={(f, t) => {
							setFrom(f);
							setTo(t);
						}}
						describedBy={retentionId}
					/>
					<p
						id={retentionId}
						role="status"
						className={`mt-1 text-xs ${partial ? "text-fg" : "text-muted"}`}
					>
						{partial
							? RETENTION_TEXT.partial(
									formatAbsoluteDate(firstFullDay) ?? firstFullDay,
								)
							: RETENTION_TEXT.kept}
					</p>
				</div>
			</div>
			{filters}
			<GroupByChoice
				groupBy={groupBy}
				setGroupBy={setGroupBy}
				updating={updating}
			/>
		</div>
	);
}

/** Page-level actions; they sit in the page header next to the title. */
export function ExportActions({
	disabled,
	noMetrics,
	exporting,
	onExportCSV,
	onCopyCSV,
	notice,
}: ExportActionsProps) {
	const reasonId = useId();
	// Kept focusable with the reason attached, so keyboard and screen-reader users get it too
	const exportBlocked = !disabled && Boolean(noMetrics);
	// Busy keeps focus on the button (a disabled one would drop it); the press is ignored here
	const csvBlocked = exportBlocked || Boolean(exporting);
	return (
		// A fixed width beside the title, so a message does not squeeze the title's text
		<div className="flex w-full flex-col sm:w-72 sm:items-end">
			<div className="flex items-center gap-2">
				<Button
					size="sm"
					// Rows going away mid-export (new range, failed refetch) must not drop its focus. If they
					// are still gone when it ends, the button is disabled then and focus may fall to the
					// page; the notice line announces the result. Accepted: rare, nothing is lost
					disabled={disabled && !exporting}
					aria-disabled={csvBlocked || undefined}
					aria-busy={exporting || undefined}
					aria-describedby={exportBlocked ? reasonId : undefined}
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
					aria-describedby={exportBlocked ? reasonId : undefined}
					onClick={() => {
						if (!exportBlocked) onCopyCSV();
					}}
					title="Copy CSV to clipboard"
					aria-label="Copy CSV to clipboard"
				>
					<Copy aria-hidden="true" className="size-4" />
				</Button>
			</div>
			{/* Visible on touch too. Room for two lines, the longest message: the page never jumps */}
			<div className="mt-1 min-h-8 text-xs text-muted sm:text-right">
				<p id={reasonId}>{exportBlocked ? EXPORT_TEXT.needsMetric : ""}</p>
				{notice}
			</div>
		</div>
	);
}

export default Controls;
