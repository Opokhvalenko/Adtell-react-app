import { Trophy } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { PHONE_QUERY, useMediaQuery } from "@/lib/useMediaQuery";
import { bidderName, OWN_AD_SERVER_BIDDER, slotName } from "./auctionNames";
import { type BidInfo, type LossReason, lossReason } from "./auctionSummary";
import { AUCTION_TEXT, PILL } from "./auctionText";

/** The bids table shows the newest rows first. */
const MAX_BID_ROWS = 10;

function statusText(reason: LossReason | null): string {
	if (!reason) return AUCTION_TEXT.notWon;
	return reason.kind === "own"
		? AUCTION_TEXT.lostToOwn
		: AUCTION_TEXT.lostTo(bidderName(reason.winner));
}

function BidStatus({ bid, bids }: { bid: BidInfo; bids: BidInfo[] }) {
	if (!bid.winner)
		return (
			<span className="text-xs font-normal text-muted">
				{statusText(lossReason(bid, bids))}
			</span>
		);
	return (
		<span className="inline-flex flex-wrap items-center gap-1.5">
			<span
				className={`${PILL} inline-flex items-center gap-1 bg-accent-soft text-accent-ink`}
			>
				<Trophy aria-hidden="true" className="size-3" />
				{AUCTION_TEXT.won}
			</span>
			{bid.adapter === OWN_AD_SERVER_BIDDER && (
				<span className={`${PILL} border border-border text-fg`}>
					{AUCTION_TEXT.direct}
				</span>
			)}
		</span>
	);
}

/**
 * The box does not get lower when a new auction empties the table: the slots under it would go up
 * and, with the next bids, down again. Measured anew when the rows or the phone layout change.
 */
function useKeptHeight(bids: BidInfo[], isPhone: boolean) {
	const ref = useRef<HTMLDivElement>(null);
	const keptAtWidth = useRef(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: measured when these change
	useLayoutEffect(() => {
		const box = ref.current;
		if (!box) return;
		if (box.offsetWidth !== keptAtWidth.current) box.style.minHeight = "";
		keptAtWidth.current = box.offsetWidth;
		box.style.minHeight = `${box.offsetHeight}px`;
	}, [bids, isPhone]);
	return ref;
}

/** The newest bids first. On a phone the status stands under the bidder's name: four columns do not fit. */
export function BidsTable({
	bids,
	nothingCame,
}: {
	bids: BidInfo[];
	/** The last auction is over and there is nothing more to wait for. */
	nothingCame: boolean;
}) {
	const isPhone = useMediaQuery(PHONE_QUERY);
	const boxRef = useKeptHeight(bids, isPhone);
	const latestBids = bids.slice(-MAX_BID_ROWS).reverse();
	return (
		<>
			{/* As high as three rows from the start (two AdTell wins and a bid that lost), so the slots
			    under the table stay where they are when the bids come. Below ad-fit «Won» and
			    «Direct» may stand one under the other, and the rows are higher */}
			<div
				ref={boxRef}
				className="flex min-h-58.25 flex-col overflow-hidden rounded-card border border-border bg-surface max-ad-fit:min-h-76.25 sm:min-h-40.25"
			>
				{bids.length === 0 ? (
					<p className="my-auto text-balance px-4 py-6 text-center text-sm text-muted">
						{nothingCame ? AUCTION_TEXT.noBidsThisTime : AUCTION_TEXT.noBids}
					</p>
				) : (
					<section
						aria-label={AUCTION_TEXT.bids}
						// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable table must be reachable by keyboard (WCAG 2.1.1)
						tabIndex={0}
						className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
					>
						<table className="min-w-full text-sm">
							<thead className="bg-surface-2/60 text-left text-xs font-medium uppercase tracking-wider text-muted">
								<tr>
									<th scope="col" className="px-3 py-2 font-medium max-sm:px-2">
										{AUCTION_TEXT.colBidder}
									</th>
									<th scope="col" className="px-3 py-2 font-medium max-sm:px-2">
										{AUCTION_TEXT.colSlot}
									</th>
									<th
										scope="col"
										className="px-3 py-2 text-right font-medium max-sm:px-2"
									>
										{AUCTION_TEXT.colCpm}
									</th>
									{!isPhone && (
										<th scope="col" className="px-3 py-2 font-medium">
											{AUCTION_TEXT.colStatus}
										</th>
									)}
								</tr>
							</thead>
							<tbody className="divide-y divide-border border-t border-border">
								{latestBids.map((bid) => (
									<tr key={`${bid.adUnitCode}-${bid.adapter}`}>
										<th
											scope="row"
											// Read out with the other cells of the row: the name without the status below it
											abbr={isPhone ? bidderName(bid.adapter) : undefined}
											className="px-3 py-2.5 text-left font-medium text-fg max-sm:px-2 sm:whitespace-nowrap"
										>
											{bidderName(bid.adapter)}
											{isPhone && (
												<div className="mt-1">
													<BidStatus bid={bid} bids={bids} />
												</div>
											)}
										</th>
										<td className="px-3 py-2.5 text-xs text-muted max-sm:px-2 sm:whitespace-nowrap">
											{slotName(bid.adUnitCode)}
										</td>
										<td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-fg max-sm:px-2">
											{bid.cpm.toFixed(2)}{" "}
											<span className="text-xs text-muted">{bid.currency}</span>
										</td>
										{!isPhone && (
											<td className="whitespace-nowrap px-3 py-2.5">
												<BidStatus bid={bid} bids={bids} />
											</td>
										)}
									</tr>
								))}
							</tbody>
						</table>
					</section>
				)}
			</div>
			{bids.length > MAX_BID_ROWS && (
				<p className="text-xs text-muted">
					{AUCTION_TEXT.showing(MAX_BID_ROWS, bids.length)}
				</p>
			)}
		</>
	);
}
