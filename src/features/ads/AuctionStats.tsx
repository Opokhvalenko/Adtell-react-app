import { Info } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import AuctionLog, { type LoggedEvent } from "./AuctionLog";
import { AuctionTitle } from "./AuctionTitle";
import {
	type BidInfo,
	endedWithNothing,
	recordBid,
	recordWin,
	summarizeBids,
} from "./auctionSummary";
import { AUCTION_TEXT } from "./auctionText";
import { BidsTable } from "./BidsTable";
import { type AuctionEvent, currencyOf } from "./describeEvent";

/** How many events the page keeps; the log says how many there were in all. */
const MAX_EVENTS = 100;

function toStr(x: unknown, fallback = "unknown") {
	return typeof x === "string" && x ? x : fallback;
}
function toNum(x: unknown, fallback = 0) {
	const n = Number(x);
	return Number.isFinite(n) ? n : fallback;
}

type Props = {
	/** What the visitor's own run came to, shown with the heading. */
	status?: string;
	/** The ad module did not load. */
	unavailable?: boolean;
};

export default function AuctionStats({
	status = "",
	unavailable = false,
}: Props) {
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
	const logId = useId();
	const live = events.length > 0;
	const nothingCame = bids.length === 0 && endedWithNothing(events);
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
			<AuctionTitle
				id={`${logId}-title`}
				live={live}
				idle={unavailable || nothingCame}
				nothingCame={nothingCame}
				status={status}
			/>

			{/* Closer together below ad-fit: an average and its currency stay on one line there */}
			<dl className="grid grid-cols-3 gap-x-2 max-ad-fit:gap-x-1 sm:gap-x-3">
				{tiles.map((tile) => (
					<div
						key={tile.label}
						className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-1 rounded-card border border-border bg-surface px-2 py-3 sm:p-4"
					>
						<dt className="wrap-break-word text-xs font-medium text-muted">
							{tile.label}
						</dt>
						<dd className="wrap-break-word text-lg font-semibold tabular-nums text-fg sm:text-2xl">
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
						{/* Keeps its line while it is empty: «No wins yet» comes with the bids and goes with
						    the first win, and everything below would move twice */}
						<dd
							aria-hidden={tile.hint === null}
							className="line-clamp-2 min-h-4 text-xs text-muted"
						>
							{tile.hint}
						</dd>
					</div>
				))}
			</dl>

			<BidsTable bids={bids} nothingCame={nothingCame} />

			<p className="flex max-w-2xl items-start gap-2 text-sm text-muted">
				<Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
				{AUCTION_TEXT.howItWorks}
			</p>

			<div className="space-y-2">
				<button
					type="button"
					aria-expanded={isExpanded}
					aria-controls={`${logId}-log`}
					onClick={() => setIsExpanded((v) => !v)}
					className="link inline-flex items-center pointer-coarse:min-h-11 text-sm"
				>
					{isExpanded ? AUCTION_TEXT.hideLog : AUCTION_TEXT.showLog}
				</button>
				{isExpanded && (
					<AuctionLog
						id={`${logId}-log`}
						events={events}
						// The newest event is first, and ids count every event, kept or not
						total={events[0]?.id ?? 0}
					/>
				)}
			</div>
		</section>
	);
}
