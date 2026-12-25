# Prebid research: `bidWon`, `getHighestCpmBids` and `onEvent('bidResponse')`

Two questions from the header-bidding lectures, answered for this code base.
Prebid claims are checked against the Prebid.js source the bundle is built from
(`public/prebid/prebid.js`, version 10.11.0-pre, fork
[`Opokhvalenko/Prebid.js@f8d46ac`](https://github.com/Opokhvalenko/Prebid.js/tree/f8d46acaad9bb6834714d3f66cf2136c9421b5fe)).
Short name for that source below: **Prebid `src/…`**.

## How an ad gets on the page here

1. `runAuction` adds the ad units and calls `pbjs.requestBids` with a `bidsBackHandler`
   ([`modules/prebid.auction.js`](../../modules/prebid.auction.js), `runAuction`).
2. In the handler, `snapshotBids` reads `pbjs.getBidResponsesForAdUnitCode(code)` for every slot
   right away, before any `await` (`getBidsForCode`, `snapshotBids`).
3. `chooseWinners` mixes in the direct-sold line item from our own ad server (`/api/bid`,
   [`modules/ownAdServer.js`](../../modules/ownAdServer.js)) and `pickWinner` picks one bid per slot:
   own ad server first, then the slot's preferred bidder, then Adtelligent, then the highest CPM.
   The request starts with the auction and runs beside the bidders; the handler waits for it, up to
   `REQUEST_TIMEOUT_MS` (2 s). There is one request per slot, joined by `Promise.all`, so the slowest
   slot's request holds every slot of the auction. 2 s is about twice the slowest answer measured on prod (22.12.2026, AFE-R77: at 800 ms,
   line items the server sent a little later were lost and slots stayed empty). A server asleep on
   Render (about 40 s) is past the limit: the slot falls back to a bidder's bid, or the empty bar.
   Because that line item always wins, it is drawn as soon as the answer is in, without waiting
   for the bidders' timeout (`hb:directSold:shown`; not with GAM). The handler then decides only
   the slots it did not fill, and ends the auction at once when there are none.
4. `drawOnce` (one per auction: each slot is drawn and counted once, whichever pass comes first)
   → `renderDirect` → `createAdFrame` loads `/ad-frame.html` in a sandboxed iframe
   (no `allow-same-origin`), and `connectAdFrame` hands it `winner.ad` through a `MessagePort`
   (until 14.12.2026 it was `srcdoc`; see [Creative frame](README.md#creative-frame-ad-framehtml-and-csp)).
5. Slots still empty get one more pass after `LATE_PASS_MS`, then `finishWithoutWinner`
   (Adtelligent's bid or the empty bar).

GPT (`setTargetingForGPTAsync` + `googletag.pubads().refresh`) runs only when `USE_GAM` is on.
It is off in the deployed build, so on the live site step 4 is the only render path.

## Q1. Why rendering on `bidWon` did not work

**Short answer:** `bidWon` is not an "auction finished" event. Prebid emits it when **Prebid itself
renders** a bid. This code renders the winner itself, so Prebid never knows the bid won, and the
event never comes. Waiting for `bidWon` to start rendering is a deadlock: render needs the event,
the event needs the render.

**Where Prebid emits it.** `BID_WON` has one emitter, `markWinningBid` in Prebid
[`src/adRendering.ts`](https://github.com/Opokhvalenko/Prebid.js/blob/f8d46acaad9bb6834714d3f66cf2136c9421b5fe/src/adRendering.ts#L64-L69)
(it also fires the bid's win pixels). It is reached from:

| Path                                                | How it gets to `markWinningBid`                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pbjs.renderAd(doc, adId)`                          | `renderAdDirect` → `handleRender` → `deferRendering` → `markWinner` → `markWinningBid` ([`src/adRendering.ts`](https://github.com/Opokhvalenko/Prebid.js/blob/f8d46acaad9bb6834714d3f66cf2136c9421b5fe/src/adRendering.ts#L255-L323))                                                                                                                                |
| GPT + Prebid Universal Creative                     | the GAM line item's creative posts a render request to the page; Prebid handles it in `handleRenderRequest` → the same `handleRender` path ([`src/secureCreatives.js`](https://github.com/Opokhvalenko/Prebid.js/blob/f8d46acaad9bb6834714d3f66cf2136c9421b5fe/src/secureCreatives.js#L86), [docs](https://docs.prebid.org/overview/prebid-universal-creative.html)) |
| `pbjs.markWinningBidAsUsed({ adId, events: true })` | calls `markWinningBid` directly; without `events: true` it only marks the bid used ([`src/prebid.ts`](https://github.com/Opokhvalenko/Prebid.js/blob/f8d46acaad9bb6834714d3f66cf2136c9421b5fe/src/prebid.ts#L1112-L1160)). Registered only in builds with the video feature                                                                                          |

`auctionEnd` and `bidsBackHandler` do not emit it. Neither does putting `bid.ad` into an iframe by hand.

**In this repo.** `pbjs.renderAd` is never called; `renderDirect` writes the markup itself
([`modules/prebid.auction.js`](../../modules/prebid.auction.js), `renderDirect`, `createAdFrame`).
With GAM off there is no Universal Creative either. So the `bidWon` listeners subscribe and wait
forever:

- debug log: `hookPrebidEvents` in `modules/prebid.auction.js`
- analytics: `setupPrebidAnalytics` in [`modules/analytics.module.js`](../../modules/analytics.module.js)
- Stats page: [`src/features/ads/AuctionStats.tsx`](../../src/features/ads/AuctionStats.tsx) marks a row as the winner only on `bidWon`, or from its `pbjs.getAllWinningBids()` fallback, which is empty for the same reason (Prebid adds a bid to its winners only when it renders it or is told the bid was used)

That is why the Stats page shows 0 wins while ads are on screen.

**Earlier explanation that does not hold.** "`bidWon` did not fire because GPT runs its own auction"
is true only for the GAM path, where GAM may pick its own line item over Prebid's `hb_pb` one.
In the deployed build GAM is off and the cause is the one above.

**Fixes, in order of how much they change:**

1. Keep our renderer and tell Prebid: after `renderDirect`, emit the win ourselves
   (`markWinningBidAsUsed({ adId, events: true })` if the bundle has it, or our own `bidWon`-shaped
   analytics event). Smallest change; win pixels must not fire twice.
2. Let Prebid render: create the sandboxed iframe as now, then call `pbjs.renderAd(frame.contentDocument, adId)`.
   Prebid emits `bidWon`, `adRenderSucceeded` / `adRenderFailed`, and marks the bid `rendered`.
   Conflict: our sandbox has no `allow-same-origin`, so the page cannot reach `contentDocument`.
   Prebid's cross-origin answer is the Universal Creative (`postMessage`), which needs a creative wrapper.
3. GAM path only: Universal Creative in the GAM line item; Prebid emits `bidWon` when GAM picks the Prebid line item.

**Chosen (LIVE-09 fix):** option 1 without Prebid's call. `renderDirect` reports each ad it puts in
a slot through `reportWin`: one `hb:bidWon` entry in the `ads:prebid` log (Ad Demo's table) and one
`bidWon` event to the backend stats (`window.__analytics.bidWon`). Option 2 stays off because of the
sandbox. `markWinningBidAsUsed` is not used: own ad server bids are not Prebid bids, and the
pre-release bundle may not have it. The win event is kept inside the backend's analytics schema
(`winPayload`: CPM 0..1000, three-letter currency, short strings), because one bad event makes the
backend reject the whole batch.

**Stale bids (AFE-R36).** `getBidResponsesForAdUnitCode` returns the bids of every finished auction
still in Prebid's cache. Each auction now passes its own `auctionId` (a UUID) to `requestBids`, and
only bids with that id can win. Checked live 09.12 on Prebid 10.11.0-pre: the id passed in is the
one on every bid and on `auctionInit` / `bidResponse` / `auctionEnd`.

## Q2. `getHighestCpmBids` vs `onEvent('bidResponse')`

|         | `pbjs.getHighestCpmBids(code?)`                                                                                                                                                                                                                 | `pbjs.onEvent('bidResponse', fn)`                                                                                                                                                                                                                          |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Style   | pull: you ask after the auction                                                                                                                                                                                                                 | push: Prebid calls you per bid                                                                                                                                                                                                                             |
| When    | any time; useful after `bidsBackHandler` / `auctionEnd`                                                                                                                                                                                         | as each bid arrives, before the auction ends                                                                                                                                                                                                               |
| Returns | one bid per ad unit: the highest CPM                                                                                                                                                                                                            | every bid, one call each                                                                                                                                                                                                                                   |
| Skips   | bids already `rendered`, expired bids, locked bids, zero CPM (unless `allowZeroCpmBids`)                                                                                                                                                        | nothing: late, low and later-rejected bids all show up                                                                                                                                                                                                     |
| Source  | `targeting.getWinningBids` → `getBidsReceived` with `isBidNotExpired`, `isUnusedBid`, `isBidNotLocked` ([`src/targeting.ts`](https://github.com/Opokhvalenko/Prebid.js/blob/f8d46acaad9bb6834714d3f66cf2136c9421b5fe/src/targeting.ts#L40-L59)) | `events.emit(BID_RESPONSE)` per added bid ([`src/auction.ts`](https://github.com/Opokhvalenko/Prebid.js/blob/f8d46acaad9bb6834714d3f66cf2136c9421b5fe/src/auction.ts#L591), [docs](https://docs.prebid.org/dev-docs/publisher-api-reference/onEvent.html)) |

**What each is for.**

- `getHighestCpmBids` is the "who won" question Prebid already answers with its own rules. It is the
  same list Prebid uses for GAM targeting. Use it when the winner is simply the top CPM.
- `onEvent('bidResponse')` is a stream for logging, analytics and live UI (a bid table that fills in).
  To pick a winner from it you would collect bids yourself, wait for the end, and still filter
  expired and used bids. That reimplements `getHighestCpmBids`, badly.

**What this code does, and why.**

- Winner selection uses neither. It snapshots `getBidResponsesForAdUnitCode(code)` (all bids for a
  slot) because `pickWinner` does not want the top CPM: own ad server line item first, then the
  slot's preferred demo bidder, then Adtelligent, then CPM. `getHighestCpmBids` would hide the bids
  it needs, and does not know about the direct-sold bid from `/api/bid`.
- The snapshot is taken before any `await`, because a refresh can start the next auction while the
  handler waits for `/api/bid` (up to `REQUEST_TIMEOUT_MS`, step 3 above).
- `onEvent` (including `bidResponse`) is only used for the debug log and analytics, which is the right use.
- `getHighestCpmBids` appears only in the debug status of
  [`modules/analytics.module.js`](../../modules/analytics.module.js) (`prebidStatus`).

**A limit of this choice, now closed (AFE-R36).** `getBidResponsesForAdUnitCode` reads bids from
every completed auction still in Prebid's cache, with no filter for expired or rendered bids
([`src/prebid.ts`](https://github.com/Opokhvalenko/Prebid.js/blob/f8d46acaad9bb6834714d3f66cf2136c9421b5fe/src/prebid.ts#L601-L609)),
unlike `getHighestCpmBids`. Our renderer never marks bids `rendered`, so after a refresh
`pickWinner` could choose a bid from an earlier auction. Each auction now passes its own UUID as
`requestBids({ auctionId })`, and `getBidsForCode` keeps only bids with that id (in the main pass,
the late pass and the Adtelligent fallback). Checked live on Prebid 10.11.0-pre: the id passed in is
the one on every bid of that auction.

**Also worth knowing.** `ensurePrebid` passes `bidderSettings` (`bidCpmAdjustment` +0.5 / +0.6 / +0.7)
to `setConfig`, but Prebid reads bidder settings only from the global `pbjs.bidderSettings`, so the
adjustment does nothing: every `cpm` both APIs see is the bidder's own bid.

## Note: the «sandboxed … cookie» console error is expected

DevTools shows one `SecurityError: Failed to read the 'cookie' property from 'Document': The document is sandboxed and lacks the 'allow-same-origin' flag` each time an Adtelligent creative loads.

- **When it shows:** only when an Adtelligent bid wins a slot. The own line item is drawn first, so usually the slots hold AdTell ads and the console is clean.
- **Who throws it:** Adtelligent's user-sync script `https://<adHost>/sync.js?aid=…` (the host varies per bid, for example `ads122.adtelligent.com`). The creative's `display.js` appends it. Its `getCookie` is called from `get_gdpr_consent` with no `try`. Our own code never reads `document.cookie`: not `public/ad-frame.html`, not `connectAdFrame`.
- **Why:** the creative runs in `/ad-frame.html`, sandboxed without `allow-same-origin` on purpose (`AD_SANDBOX` in `modules/prebid.auction.js`). Its document has an opaque origin, so it has no cookies and reading `document.cookie` throws.
- **Effect:** the throw stops `sync.js` before `syncIframe` and before its 2-second retry, so Adtelligent's user sync never runs. The ad itself renders and counts its impression. The Privacy page's «User syncing is off» (`src/features/info/infoText.ts`) depends on this for Adtelligent's script: if Adtelligent ever wraps the read in a `try`, the error disappears and the sync starts. Recheck this whenever ads or Privacy change.
- **Why we leave it:**
  - a `document.cookie` stub in the frame would hide the error, but `sync.js` would then go on, find no CMP and load a hidden `/sync/?aid=…&gdpr_source=none&refer=` iframe: user syncing (`refer` is empty because the frame has `referrerpolicy="no-referrer"`, but the sync request and Adtelligent's ID matching still happen);
  - `allow-same-origin` would give creatives the site's origin, a security hole;
  - blocking `sync.js` with a path-based `script-src` in the frame's CSP is possible but fragile (paths are ignored after a redirect, the host varies), would narrow `script-src` for other creatives, and still logs an error (a CSP violation).
- **How to reproduce:** on production, sign in to the demo account, answer `/api/bid` with 204 in the browser (for example a Playwright route), so Adtelligent wins, and open `/ads/demo`. Expect one cookie error per creative load (`display.js` appends `sync.js` once at start; a slot refresh does not add it as far as the code shows, not checked past 30 s), no other page errors, and no requests to `ads…adtelligent.com/sync/` within 30 s. Checked on production 24.12.2026 (`ce4b9d2`).
