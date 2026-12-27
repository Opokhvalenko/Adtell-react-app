import { Info, Trophy } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { bidderName, OWN_AD_SERVER_BIDDER, slotName } from "./auctionNames";
import {
	type BidInfo,
	type LossReason,
	lossReason,
	recordBid,
	recordWin,
	summarizeBids,
} from "./auctionSummary";

interface AuctionEvent {
	ts: number;
	type: string;
	payload: unknown;
}
/** Events can share a millisecond (replayed log, several wins at once), so each gets its own id. */
type LoggedEvent = AuctionEvent & { id: number };

/** The shape shared by the small labels (status, Won, Direct); each adds its own colours. */
const PILL = "rounded-full px-2 py-0.5 text-xs font-medium";

export const AUCTION_TEXT = {
	title: "Auction",
	live: "Live",
	waiting: "Waiting for the first auction",
	bids: "Bids",
	wins: "Wins",
	avgCpm: "Avg winning CPM",
	won: "Won",
	/** Next to «Won» for an AdTell ad: sold directly, not through Prebid. */
	direct: "Direct",
	notWon: "Bid",
	// Keep in step with `pickWinner` in modules/prebid.auction.js (a test pins the rule)
	howItWorks:
		"An AdTell ad (yours from My ads or the site's own demo ad) always wins its slot, even when another bid pays more.",
	lostToOwn: "Lost to an AdTell ad",
	lostTo: (winner: string) => `Lost to ${winner}`,
	mixedCurrencies: "Mixed currencies",
	colBidder: "Bidder",
	colSlot: "Slot",
	colCpm: "CPM",
	colStatus: "Status",
	showing: (shown: number, total: number) =>
		`Showing the latest ${shown} of ${total}`,
	noBids: "No bids yet. They appear here after an auction.",
	noWins: "No wins yet",
	testMode: "Test accounts",
	showLog: "Show event log",
	hideLog: "Hide event log",
} as const;

/** The bids table shows the newest rows first. */
const MAX_BID_ROWS = 10;
const MAX_EVENTS = 100;
const MAX_LOG_ROWS = 20;

function toStr(x: unknown, fallback = "unknown") {
	return typeof x === "string" && x ? x : fallback;
}
function toNum(x: unknown, fallback = 0) {
	const n = Number(x);
	return Number.isFinite(n) ? n : fallback;
}

/** Prebid's default currency; an event without one (or with "") is in it. */
const DEFAULT_CURRENCY = "USD";

function currencyOf(x: unknown): string {
	const code = typeof x === "string" ? x.trim() : "";
	return code || DEFAULT_CURRENCY;
}

function statusText(reason: LossReason | null): string {
	if (!reason) return AUCTION_TEXT.notWon;
	return reason.kind === "own"
		? AUCTION_TEXT.lostToOwn
		: AUCTION_TEXT.lostTo(bidderName(reason.winner));
}

export default function AuctionStats() {
	const [events, setEvents] = useState<LoggedEvent[]>([]);
	const nextEventId = useRef(0);
	const [bids, setBids] = useState<BidInfo[]>([]);
	const [isExpanded, setIsExpanded] = useState(false);

	const applyEvent = useCallback((detail: AuctionEvent) => {
		nextEventId.current += 1;
		const logged = { ...detail, id: nextEventId.current };
		setEvents((prev) => [logged, ...prev].slice(0, MAX_EVENTS));

		if (detail.type === "bidResponse" || detail.type === "hb:bidResponse") {
			const pl = detail.payload as Record<string, unknown>;
			const adUnit = toStr(pl?.adUnitCode);
			const adapter = toStr(pl?.adapter ?? pl?.bidder);
			const cpm = toNum(pl?.cpm);
			const currency = currencyOf(pl?.currency);
			const auctionId = toStr(pl?.auctionId, "");

			setBids((prev) =>
				recordBid(prev, {
					adapter,
					cpm,
					currency,
					adUnitCode: adUnit,
					auctionId,
				}),
			);
		}

		if (detail.type === "bidWon" || detail.type === "hb:bidWon") {
			const pl = detail.payload as Record<string, unknown>;
			const adUnit = toStr(pl?.adUnitCode);
			const adapter = toStr(pl?.adapter ?? pl?.bidder, "");
			if (!adapter) return;

			const cpm = toNum(pl?.cpm);
			const currency = currencyOf(pl?.currency);
			const auctionId = toStr(pl?.auctionId, "");

			setBids((prev) =>
				recordWin(prev, {
					adapter,
					cpm,
					currency,
					adUnitCode: adUnit,
					auctionId,
				}),
			);
		}
	}, []);

	useEffect(() => {
		const log = ((window as Window).__adslog ?? []) as AdsEvt[];

		const getEvtType = (v: AdsEvt): string | undefined => {
			const t = (v.type ?? v.event) as unknown;
			return typeof t === "string" ? t : undefined;
		};

		const interesting: AdsEvt[] = log.filter((e): e is AdsEvt => {
			const t = getEvtType(e);
			return (
				!!t &&
				(t === "bidResponse" ||
					t === "hb:bidResponse" ||
					t === "bidWon" ||
					t === "hb:bidWon")
			);
		});

		// The module keeps the log newest first (unshift); replay it in the order it happened
		for (const e of [...interesting].reverse()) {
			const t = getEvtType(e);
			if (!t) continue;
			applyEvent({
				ts: typeof e.ts === "number" ? e.ts : Date.now(),
				type: t,
				payload: e.payload ?? e,
			});
		}

		type PB =
			| {
					getAllWinningBids?: () => unknown[];
					getBidResponsesForAdUnitCode?: (code: string) => { bids?: unknown[] };
			  }
			| undefined;

		type WinLike = {
			adUnitCode?: unknown;
			adUnit?: { code?: unknown };
			adapter?: unknown;
			bidder?: unknown;
			bidderCode?: unknown;
			cpm?: unknown;
			currency?: unknown;
			cur?: unknown;
		};

		// Prebid's own win list is only a fallback: when the log already has wins it is newer
		// (a bid that came after a win must not be marked "Won" again)
		const logHasWins = interesting.some((e) =>
			getEvtType(e)?.endsWith("bidWon"),
		);
		const pb = window.pbjs as PB;
		if (!logHasWins && pb?.getAllWinningBids) {
			try {
				const wins = pb.getAllWinningBids() || [];
				for (const w of wins as WinLike[]) {
					const adUnitCode =
						(typeof w.adUnitCode === "string" && w.adUnitCode) ||
						(typeof w.adUnit?.code === "string" ? w.adUnit.code : undefined);

					const adapter =
						(typeof w.adapter === "string" && w.adapter) ||
						(typeof w.bidder === "string" && w.bidder) ||
						(typeof w.bidderCode === "string" ? w.bidderCode : undefined);

					const bidder =
						(typeof w.bidder === "string" && w.bidder) ||
						(typeof w.bidderCode === "string" ? w.bidderCode : undefined);

					const cpm = toNum(w.cpm, 0);
					const currency =
						(typeof w.currency === "string" && w.currency) || currencyOf(w.cur);

					applyEvent({
						ts: Date.now(),
						type: "hb:bidWon",
						payload: { adUnitCode, adapter, bidder, cpm, currency },
					});
				}
			} catch {
				// An older Prebid build without winning bids: the live events below still fill the table
			}
		}

		const handlePrebidEvent = (event: CustomEvent<AuctionEvent>) => {
			// Any script can dispatch "ads:prebid"; ignore events without a payload
			if (event.detail) applyEvent(event.detail);
		};
		window.addEventListener("ads:prebid", handlePrebidEvent as EventListener);
		return () => {
			window.removeEventListener(
				"ads:prebid",
				handlePrebidEvent as EventListener,
			);
		};
	}, [applyEvent]);

	const summary = summarizeBids(bids);
	const latestBids = bids.slice(-MAX_BID_ROWS).reverse();
	const logId = useId();
	const live = events.length > 0;
	// Bids came in, but none won yet: say so instead of a bare 0 and dash
	const winsHint =
		summary.bids > 0 && summary.wins === 0 ? AUCTION_TEXT.noWins : null;
	const tiles: {
		label: string;
		value: string;
		unit: string | null;
		hint: string | null;
	}[] = [
		{
			label: AUCTION_TEXT.bids,
			value: String(summary.bids),
			unit: null,
			hint: null,
		},
		{
			label: AUCTION_TEXT.wins,
			value: String(summary.wins),
			unit: null,
			hint: winsHint,
		},
		{
			label: AUCTION_TEXT.avgCpm,
			value: summary.avgWinCpm === null ? "—" : summary.avgWinCpm.toFixed(2),
			unit: summary.avgWinCpm === null ? null : summary.winCurrency,
			hint: summary.mixedCurrencies ? AUCTION_TEXT.mixedCurrencies : winsHint,
		},
	];

	return (
		<section aria-labelledby={`${logId}-title`} className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-3">
					<h2 id={`${logId}-title`} className="text-lg font-semibold text-fg">
						{AUCTION_TEXT.title}
					</h2>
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
					<span className={`${PILL} border border-border text-muted`}>
						{AUCTION_TEXT.testMode}
					</span>
				</div>
				<button
					type="button"
					aria-expanded={isExpanded}
					aria-controls={`${logId}-log`}
					onClick={() => setIsExpanded((v) => !v)}
					className="link inline-flex items-center pointer-coarse:min-h-11 text-sm"
				>
					{isExpanded ? AUCTION_TEXT.hideLog : AUCTION_TEXT.showLog}
				</button>
			</div>

			<dl className="grid grid-cols-3 gap-2 sm:gap-3">
				{tiles.map((tile) => (
					<div
						key={tile.label}
						className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-1 rounded-card border border-border bg-surface p-3 sm:p-4"
					>
						<dt className="wrap-break-word text-xs font-medium text-muted">
							{tile.label}
						</dt>
						<dd className="truncate text-lg font-semibold tabular-nums text-fg sm:text-2xl">
							{tile.value}
							{tile.unit && (
								<>
									{" "}
									<span className="text-xs font-normal text-muted">
										{tile.unit}
									</span>
								</>
							)}
						</dd>
						{tile.hint && (
							<dd className="line-clamp-2 text-xs text-muted">{tile.hint}</dd>
						)}
					</div>
				))}
			</dl>

			<p className="flex items-start gap-2 text-sm text-muted">
				<Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
				{AUCTION_TEXT.howItWorks}
			</p>

			<div className="overflow-hidden rounded-card border border-border bg-surface">
				{bids.length === 0 ? (
					<p className="px-4 py-6 text-center text-sm text-muted">
						{AUCTION_TEXT.noBids}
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
									<th scope="col" className="px-3 py-2 font-medium">
										{AUCTION_TEXT.colBidder}
									</th>
									<th scope="col" className="px-3 py-2 font-medium">
										{AUCTION_TEXT.colSlot}
									</th>
									<th scope="col" className="px-3 py-2 text-right font-medium">
										{AUCTION_TEXT.colCpm}
									</th>
									<th scope="col" className="px-3 py-2 font-medium">
										{AUCTION_TEXT.colStatus}
									</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-border border-t border-border">
								{latestBids.map((bid) => (
									<tr key={`${bid.adUnitCode}-${bid.adapter}`}>
										<th
											scope="row"
											className="whitespace-nowrap px-3 py-2.5 text-left font-medium text-fg"
										>
											{bidderName(bid.adapter)}
										</th>
										<td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted">
											{slotName(bid.adUnitCode)}
										</td>
										<td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-fg">
											{bid.cpm.toFixed(2)}{" "}
											<span className="text-xs text-muted">{bid.currency}</span>
										</td>
										<td className="whitespace-nowrap px-3 py-2.5">
											{bid.winner ? (
												<span className="inline-flex items-center gap-1.5">
													<span
														className={`${PILL} inline-flex items-center gap-1 bg-accent-soft text-accent-ink`}
													>
														<Trophy aria-hidden="true" className="size-3" />
														{AUCTION_TEXT.won}
													</span>
													{bid.adapter === OWN_AD_SERVER_BIDDER && (
														<span
															className={`${PILL} border border-border text-fg`}
														>
															{AUCTION_TEXT.direct}
														</span>
													)}
												</span>
											) : (
												<span className="text-xs text-muted">
													{statusText(lossReason(bid, bids))}
												</span>
											)}
										</td>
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

			{isExpanded && (
				<ol
					id={`${logId}-log`}
					className="max-h-80 space-y-1 overflow-y-auto rounded-card border border-border bg-surface p-2"
				>
					{events.slice(0, MAX_LOG_ROWS).map((event) => (
						<li
							key={event.id}
							className="rounded-control p-2 text-xs odd:bg-surface-2/50"
						>
							<div className="mb-1 flex items-center justify-between gap-3">
								<span className="font-mono font-medium text-fg">
									{event.type}
								</span>
								<span className="font-mono tabular-nums text-muted">
									{new Date(event.ts).toLocaleTimeString()}
								</span>
							</div>
							<pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-muted">
								{JSON.stringify(event.payload, null, 2)}
							</pre>
						</li>
					))}
				</ol>
			)}
		</section>
	);
}
