import { useSlowPending } from "@/lib/useSlowPending";

export const WAKE_UP_TEXT =
	"The demo server runs on free hosting and is waking up. This can take up to a minute.";

/** Shown only while `pending` lasts longer than a normal request. */
export default function WakeUpNotice({ pending }: { pending: boolean }) {
	const slow = useSlowPending(pending);
	// The live region stays mounted and only its text changes, so screen readers announce it
	return (
		<output className="mt-3 block max-w-md empty:m-0 text-center text-sm text-gray-600 dark:text-gray-400">
			{slow ? WAKE_UP_TEXT : null}
		</output>
	);
}
