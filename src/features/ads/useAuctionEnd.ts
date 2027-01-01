import { useCallback, useEffect, useRef, useState } from "react";
import type { AuctionEvent } from "./describeEvent";

/** The auction to wait for: none, the next one to start, or the one with this id. */
type Watched =
	{ kind: "none" } | { kind: "next" } | { kind: "running"; auctionId: string };

function auctionIdOf(payload: unknown): string | null {
	if (typeof payload !== "object" || payload === null) return null;
	const id = "auctionId" in payload ? payload.auctionId : null;
	return typeof id === "string" && id ? id : null;
}

/**
 * When the bidding of the auction the visitor asked for ended, or null. The ad module's `requestAndDisplay` cannot
 * tell: it returns once the auction is started, or queued behind one that still runs. So this
 * follows Prebid's own events, from the first `auctionInit` after `watchNext` to the `auctionEnd`
 * with the same id. The ads can come a moment later: our own ad server may still be answering.
 */
export function useAuctionEnd() {
	const [endedAt, setEndedAt] = useState<number | null>(null);
	const watched = useRef<Watched>({ kind: "none" });

	useEffect(() => {
		const onEvent = (event: Event) => {
			// Any script can dispatch "ads:prebid", also without a detail
			const detail = (event as CustomEvent<AuctionEvent | null>).detail;
			const auctionId = auctionIdOf(detail?.payload);
			if (!auctionId) return;
			const now = watched.current;
			if (now.kind === "next" && detail?.type === "hb:auctionInit") {
				watched.current = { kind: "running", auctionId };
			} else if (
				now.kind === "running" &&
				now.auctionId === auctionId &&
				detail?.type === "hb:auctionEnd"
			) {
				watched.current = { kind: "none" };
				setEndedAt(Date.now());
			}
		};
		window.addEventListener("ads:prebid", onEvent);
		return () => window.removeEventListener("ads:prebid", onEvent);
	}, []);

	/** Call right before asking for an auction: the last one's end is forgotten. */
	const watchNext = useCallback(() => {
		watched.current = { kind: "next" };
		setEndedAt(null);
	}, []);
	const stopWatching = useCallback(() => {
		watched.current = { kind: "none" };
	}, []);

	return { endedAt, watchNext, stopWatching };
}
