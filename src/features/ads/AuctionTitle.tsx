import { AUCTION_TEXT, PILL } from "./auctionText";

type Props = {
	id: string;
	/** Events have come: the auction on this page is running or ran. */
	live: boolean;
	/** Nothing runs and nothing is waited for: the module did not load, or the auction brought no ad. */
	idle: boolean;
	/** The auction is over and brought no bid. The table shows it, here it is read out. */
	nothingCame: boolean;
	/** What the visitor's own run came to; empty until it ends. */
	status: string;
};

/** The heading of the auction block and its state. */
export function AuctionTitle({ id, live, idle, nothingCame, status }: Props) {
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
			<h2 id={id} className="text-xl font-semibold text-fg">
				{AUCTION_TEXT.title}
			</h2>
			<span className={`${PILL} border border-border text-muted`}>
				{AUCTION_TEXT.testMode}
			</span>
			{/* A line of its own on a phone: beside the heading it wraps or not as its words change, and
			    everything below would move */}
			<div className="flex items-center min-h-4 gap-3 max-sm:w-full">
				{/* «Live» beside «Bidding finished» or «No bids this time» would say two things at once */}
				{status === "" && !idle && (
					<span className="inline-flex items-center gap-1.5 text-xs text-muted">
						<span aria-hidden="true" className="relative flex size-2">
							{live && (
								<span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
							)}
							<span
								className={`relative inline-flex size-2 rounded-full ${live ? "bg-accent" : "bg-border"}`}
							/>
						</span>
						{live ? AUCTION_TEXT.live : AUCTION_TEXT.waiting}
					</span>
				)}
				{/* Always on the page: it is read out when its text comes */}
				<output className="text-xs text-muted">
					{status}
					{nothingCame && (
						<span className="sr-only"> {AUCTION_TEXT.noBidsSpoken}</span>
					)}
				</output>
			</div>
		</div>
	);
}
