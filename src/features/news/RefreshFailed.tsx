import type { FetchStatus } from "@tanstack/react-query";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { FEED_TEXT } from "./feedText";

const STATUS_TEXT: Record<FetchStatus, string> = {
	idle: FEED_TEXT.refreshFailed,
	fetching: FEED_TEXT.retrying,
	paused: FEED_TEXT.refreshOffline,
};

type Props = {
	/** Of the feed's query: a refresh that started by itself shows the same as «Try again». */
	readonly fetchStatus: FetchStatus;
	readonly onRetry: () => void;
	/** The page's h1: takes the focus when the line goes with the focused button. */
	readonly titleRef: RefObject<HTMLHeadingElement | null>;
};

/** The line above stories that stay on screen after a refresh of the feed failed. */
export function RefreshFailed({ fetchStatus, onRetry, titleRef }: Props) {
	const busy = fetchStatus !== "idle";
	const boxRef = useRef<HTMLDivElement>(null);

	// A layout effect: its cleanup runs while the button is still on the page and has the focus
	useLayoutEffect(() => {
		const box = boxRef.current;
		return () => {
			if (box?.contains(document.activeElement)) {
				titleRef.current?.focus({ preventScroll: true });
			}
		};
	}, [titleRef]);

	return (
		<div
			ref={boxRef}
			className="mb-6 flex flex-col items-start gap-2 text-sm sm:mb-4 sm:flex-row sm:items-center sm:gap-3"
		>
			{/* Two lines on a phone, the free width from sm: the button and the stories stay in place when
			    the text changes */}
			<p
				role="alert"
				className="flex min-h-10 items-start gap-2 text-muted sm:min-h-5 sm:flex-1"
			>
				{fetchStatus === "fetching" && (
					<LoaderCircle
						aria-hidden="true"
						className="mt-0.5 size-4 shrink-0 animate-spin"
					/>
				)}
				{STATUS_TEXT[fetchStatus]}
			</p>
			<Button
				size="sm"
				aria-disabled={busy || undefined}
				onClick={() => {
					if (!busy) onRetry();
				}}
			>
				<RefreshCw aria-hidden="true" className="size-4" />
				{FEED_TEXT.retry}
			</Button>
		</div>
	);
}
