import { LoadError } from "@/components/LoadError";
import { isMalformedResponse } from "@/lib/api";
import { FEED_TEXT } from "./feedText";

type Props = {
	readonly error: unknown;
	readonly retrying: boolean;
	/** The retry waits for the network and goes on by itself. */
	readonly paused: boolean;
	readonly onRetry: () => void;
};

/** Shown instead of the whole feed when it could not be loaded. */
export function FeedError({ error, ...retry }: Props) {
	return (
		<LoadError
			{...retry}
			level={1}
			title={FEED_TEXT.errorTitle}
			message={
				isMalformedResponse(error)
					? FEED_TEXT.malformedBody
					: FEED_TEXT.errorBody
			}
		/>
	);
}
