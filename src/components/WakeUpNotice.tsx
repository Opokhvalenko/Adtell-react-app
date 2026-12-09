import { cn } from "@/lib/cn";
import { useSlowPending } from "@/lib/useSlowPending";

export const WAKE_UP_TEXT =
	"The demo server runs on free hosting and is waking up. This can take up to a minute.";

type WakeUpNoticeProps = {
	pending: boolean;
	/** What is waking up, in the words of the place that waits; the generic text by default */
	text?: string;
	className?: string;
};

/** Shown only while `pending` lasts longer than a normal request (`COLD_START_HINT_MS`). */
export default function WakeUpNotice({
	pending,
	text = WAKE_UP_TEXT,
	className = "mt-3 max-w-md text-center empty:m-0",
}: WakeUpNoticeProps) {
	const slow = useSlowPending(pending);
	// The live region stays mounted and only its text changes, so screen readers announce it
	return (
		<output
			aria-live="polite"
			className={cn("block text-sm text-muted", className)}
		>
			{slow ? text : null}
		</output>
	);
}
