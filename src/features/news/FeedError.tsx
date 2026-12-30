import { CircleAlert, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { OFFLINE_TEXT } from "@/components/wakeUpText";
import { isMalformedResponse } from "@/lib/api";
import { FEED_TEXT } from "./feedText";

type Props = {
	readonly error: unknown;
	readonly retrying: boolean;
	/** The retry waits for the network and goes on by itself. */
	readonly paused: boolean;
	readonly onRetry: () => void;
};

function statusText({ error, retrying, paused }: Omit<Props, "onRetry">) {
	if (retrying) return paused ? OFFLINE_TEXT : FEED_TEXT.retrying;
	return isMalformedResponse(error)
		? FEED_TEXT.malformedBody
		: FEED_TEXT.errorBody;
}

/** Shown instead of the whole feed when it could not be loaded. */
export function FeedError({ onRetry, ...status }: Props) {
	const { retrying, paused } = status;
	return (
		<div className="max-w-3xl py-16 text-center">
			<CircleAlert
				aria-hidden="true"
				className="mx-auto mb-3 size-8 text-muted"
			/>
			<h1
				tabIndex={-1}
				className="mb-1 text-lg font-semibold text-fg focus:outline-none"
			>
				{FEED_TEXT.errorTitle}
			</h1>
			{/* One live element for the error and the retry status, so both are announced. Two lines
			    are reserved on a phone, so the button stays under the finger when the text changes */}
			<p
				role="alert"
				className="mb-5 flex min-h-10 items-center justify-center gap-2 text-sm text-muted sm:min-h-5"
			>
				{retrying && !paused && (
					<LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
				)}
				{statusText(status)}
			</p>
			<Button
				variant="primary"
				aria-disabled={retrying || undefined}
				onClick={() => {
					if (!retrying) onRetry();
				}}
			>
				<RefreshCw aria-hidden="true" className="size-4" />
				{FEED_TEXT.retry}
			</Button>
		</div>
	);
}
