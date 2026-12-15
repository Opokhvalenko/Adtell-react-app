import { cn } from "@/lib/cn";
import { useSlowPending } from "@/lib/useSlowPending";
import { OFFLINE_TEXT, WAKE_UP_TEXT } from "./wakeUpText";

type WakeUpNoticeProps = {
	pending: boolean;
	/** What is waking up, in the words of the place that waits; the generic text by default */
	text?: string;
	/** The query waits for the network (TanStack `fetchStatus === "paused"`) and resumes by itself */
	paused?: boolean;
	className?: string;
};

/**
 * While `pending` and `paused`: the offline line at once, the reason is known.
 * While `pending` only: the wake-up line once it lasts longer than a normal request
 * (`COLD_START_HINT_MS`), counted afresh after a pause.
 */
export default function WakeUpNotice({
	pending,
	paused = false,
	text = WAKE_UP_TEXT,
	className = "mt-3 max-w-md text-center empty:m-0",
}: WakeUpNoticeProps) {
	const offline = pending && paused;
	const slow = useSlowPending(pending && !paused);
	// The live region stays mounted and only its text changes, so screen readers announce it
	return (
		<output
			aria-live="polite"
			className={cn("block text-sm text-muted", className)}
		>
			{offline ? OFFLINE_TEXT : slow ? text : null}
		</output>
	);
}
