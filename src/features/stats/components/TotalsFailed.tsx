import { LOAD_ERROR_TEXT } from "@/components/loadErrorText";
import { NAV_TEXT } from "@/components/nav/navText";
import { TEXT_BUTTON_CLASSES } from "@/components/ui/textButton";
import { OFFLINE_TEXT } from "@/components/wakeUpText";
import { useAuth } from "@/store/auth";
import { FILTER_TEXT } from "./filterText";

export type Failure = {
	/** The session is gone: «Sign in» instead of «Try again». */
	expired: boolean;
	retrying: boolean;
	/** The retry waits for the network and goes on by itself. */
	paused: boolean;
	onRetry: () => void;
};

/**
 * Why the cards above the chart have only dashes: the error itself stands in the table, far below.
 * Not an alert: that one is already read out.
 */
export function TotalsFailed({ expired, retrying, paused, onRetry }: Failure) {
	const endExpiredSession = useAuth((s) => s.endExpiredSession);
	const progress = paused ? OFFLINE_TEXT : LOAD_ERROR_TEXT.retrying;
	const signIn = expired && !retrying;
	return (
		<>
			<span className="text-fg">
				{retrying ? progress : FILTER_TEXT.totalsFailed}
			</span>
			{/* One button for both, so a retry that ends in a 401 keeps the focus */}
			<button
				type="button"
				className={`${TEXT_BUTTON_CLASSES} min-h-6 cursor-pointer`}
				aria-disabled={retrying || undefined}
				onClick={() => {
					if (signIn) endExpiredSession();
					else if (!retrying) onRetry();
				}}
			>
				{signIn ? NAV_TEXT.signIn : LOAD_ERROR_TEXT.retry}
			</button>
		</>
	);
}
