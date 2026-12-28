import { CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { isMalformedResponse } from "@/lib/api";
import { FEED_TEXT } from "./feedText";

type Props = {
	readonly error: unknown;
	readonly onRetry: () => void;
};

/** Shown instead of the whole feed when it could not be loaded. */
export function FeedError({ error, onRetry }: Props) {
	return (
		<div className="max-w-3xl py-16 text-center">
			<CircleAlert
				aria-hidden="true"
				className="mx-auto mb-3 size-8 text-muted"
			/>
			<h1 className="mb-1 text-lg font-semibold text-fg">
				{FEED_TEXT.errorTitle}
			</h1>
			<p className="mb-5 text-sm text-muted">
				{isMalformedResponse(error)
					? FEED_TEXT.malformedBody
					: FEED_TEXT.errorBody}
			</p>
			<Button variant="primary" onClick={onRetry}>
				<RefreshCw aria-hidden="true" className="size-4" />
				{FEED_TEXT.retry}
			</Button>
		</div>
	);
}
