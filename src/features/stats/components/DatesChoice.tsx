import { useId } from "react";
import { EVENT_RETENTION_DAYS } from "@/config/analytics";
import { formatAbsoluteDate } from "@/lib/format";
import { firstFullDataDay } from "../utils/dates";
import { DateRangePicker } from "./DateRangePicker";

/** How long the backend keeps the events Stats reads: the line under the dates, the empty states. */
export const RETENTION_TEXT = {
	kept: `Events are kept for ${EVENT_RETENTION_DAYS} days.`,
	partial: (firstFullDay: string) =>
		`Data before ${firstFullDay} may be missing or incomplete: events are kept for ${EVENT_RETENTION_DAYS} days.`,
	deleted: `The events of these dates are already deleted: they are kept for ${EVENT_RETENTION_DAYS} days.`,
};

type Props = {
	from: string;
	to: string;
	/** Both dates at once: one choice of the reader. */
	onChange: (from: string, to: string) => void;
};

/** The dates of the whole page, with how far back they can go. */
export function DatesChoice({ from, to, onChange }: Props) {
	const retentionId = useId();
	// Read on each render: a page left open past UTC midnight catches up on the next change
	const firstFullDay = firstFullDataDay();
	// `YYYY-MM-DD` strings compare as dates
	const partial = from < firstFullDay;

	return (
		<div className="min-w-0">
			<DateRangePicker
				from={from}
				to={to}
				onChange={onChange}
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
	);
}
