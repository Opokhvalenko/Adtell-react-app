# Ads: how the ad modules work

What the live site runs: a Prebid.js auction in the browser (own bundle, see [PREBID_BUNDLE.md](PREBID_BUNDLE.md)) plus line items from AdTell's own ad server (`/api/bid`, `modules/ownAdServer.js`). The winner is drawn in a sandboxed frame, `/ad-frame.html`. Google Ad Manager is an optional mode and is **off** on the live site; Ad Demo has one separate Google test ad (below).

What is real and what is demo: see [the main README](../../README.md#ads-what-is-real-and-what-is-demo). Setup, scripts and variables: see [Getting Started](../../README.md#getting-started).

## Module choice

`VITE_ADS_MODULE` picks the module behind `virtual:ads-module` at build time (`vite.config.ts`):

| Value    | Module                                         | Used on the live site |
| -------- | ---------------------------------------------- | --------------------- |
| `prebid` | `modules/prebid.auction.js`                    | yes                   |
| `google` | `modules/google.only.js` (GPT only, no Prebid) | no                    |
| empty    | ads off                                        | no                    |

## Prebid flow (live)

1. A page with auction slots (the feed, article pages, About, Advertise, Ad Demo) loads `/prebid/prebid.js` from the site's own origin. Sign-in, sign-up, Privacy, 404, Stats, Create ad and My ads never download it: their two house slots ask only the own ad server, as a guest (`modules/houseAds.js`), and draw the answer in the same frame (`modules/adFrame.js`).
2. Each slot asks Adtelligent (`ghb*.adtelligent.com`) and, at the same time, the own ad server (`/api/bid`, up to `REQUEST_TIMEOUT_MS`). One 300×250 slot of each page with an auction also asks Bidmatic (`adapter.bidmatic.io`): `ad-right-bidmatic` (right of the text from 1280 px; under the banner on Ad Demo at any width) or, below 1280 px, `ad-mobile-bidmatic` (inside the feed on the front page, under the page elsewhere). It gets the test `source` from [Prebid's Bidmatic page](https://docs.prebid.org/dev-docs/bidders/bidmatic.html) (`BIDMATIC_SOURCE` in `modules/prebid.auction.js`); no env switch turns it off.
3. Winner (`pickWinner`): an own ad server line item always wins; otherwise the slot's preferred partner (Bidmatic on the two slots that ask it), then Adtelligent, then the best CPM.
4. The winner is drawn in `/ad-frame.html` (see below). An impression and a win count only after the frame answers `rendered`.
5. No bid: the slot shows a "No ad right now" bar (`renderEmptySlot`), it does not collapse. An inline slot shrinks to a slim bar; the top banner keeps its reserved size, so the page under it does not move. The bar stays for the rest of that page; the next page asks again for it, even when it has the same slots, and leaves slots that show an ad alone.
6. Ad events go to `/api/analytics/events` in batches (`modules/analytics.module.js`); the Stats page reads them. `adModuleLoad` ("Ad module loaded" in Stats) is sent once per page load, when Prebid is ready and before the first auction; pages with house slots only send none.

## Optional GAM mode

Off on the live site: `VITE_ENABLE_GAM=false` in `.env.example`, and the site's CSP in `vercel.json` does not allow Google's ad hosts. Background: [research-google-only.md](research-google-only.md).

With `VITE_ADS_MODULE=prebid`, `VITE_ENABLE_GAM=true` and `VITE_GAM_NETWORK=true`, Prebid writes `hb_*` keys with `setTargetingForGPTAsync()` and asks GPT for the slots with `pubads().refresh()`; after `GPT_SAFE_FALLBACK_DELAY` the module still draws the Prebid winner itself (`modules/prebid.auction.js`). `VITE_ADS_MODULE=google` uses GPT alone; an empty GAM slot shows a placeholder.

To turn it on for a real site:

- add the GPT hosts (`securepubads.g.doubleclick.net` and others) to `script-src`, `connect-src` and `frame-src` of the site's CSP in `vercel.json`, or GPT is blocked;
- replace the demo ad units `/1234567/ad-top`, `/1234567/ad-side` and `/1234567/ad-beautiful` (the last one only in `modules/google.only.js`) with `/NETWORK_CODE/…`;
- in GAM: allow the Prebid keys (`hb_bidder`, `hb_pb`, `hb_adid`, `hb_size`, `hb_format`, `hb_source`, `hb_uuid`), add line items that target `hb_*`, and add the site's domain under Sites.

## Google test ad on Ad Demo (`/google-ad.html`)

Not part of the auction and not the GAM mode above: one ad from Google's public sample unit, loaded only after a click on "Load a Google test ad" (`src/features/ads/GoogleTestAd.tsx`).

- GPT needs `allow-same-origin`, which the creative frame never gets. So the page runs on a second address of the same Vercel project, `adtell-ads.vercel.app`, framed with `allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox`. Its origin is not the site's, so it cannot read the site's cookies, storage or DOM.
- `vercel.json`: on that host every path except `/google-ad.html` redirects to the same path on the site (not permanent). The page's own CSP is the creative frame's without `sandbox`, with `frame-ancestors https://adtell-react-app.vercel.app` and no `X-Frame-Options`. The site's CSP is unchanged: `frame-src 'self' https:` already allows the frame.
- The page starts only in a frame on the ads origin. It posts `adtell:google-ad:loading|shown|empty|blocked` to the site's origin only, and takes one message, `adtell:google-ad:refresh`, only from its parent on the site's origin. "Blocked" means the GPT script failed, or no `slotRenderEnded` came within 8 s; Ad Demo also shows it after 12 s with no answer at all (a frame that never loaded cannot send it).
- The component takes a state only from its own frame on the ads origin. The two origins are in `src/features/ads/googleAd.ts`; `src/test/googleAdPage.test.ts` runs the page's script and keeps its copies in step.
- On a preview deploy the frame still points at `adtell-ads.vercel.app`, which serves Production; the page can be checked there only after the merge.

## Creative frame (`/ad-frame.html`) and CSP

- Bid markup does not go into `srcdoc`: such a frame would inherit the page's CSP, and the site's CSP has no `'unsafe-inline'`. The creative is drawn in `public/ad-frame.html`, which has its own policy in `vercel.json`. That policy allows the creative's inline scripts and styles over https only and turns on `sandbox` itself (opaque origin, no `allow-same-origin`).
- Order: the page creates `<iframe src="/ad-frame.html" sandbox="…">`. After `load` it hands over one `MessagePort` (through `postMessage(…, "*")`, because the frame's origin is `null`), and through the port the whole document (`AD_DOC_HEAD` + creative). The frame writes it with one `document.write` and answers `rendered`. Only then is the impression counted (`reportWin`). No answer within `AD_FRAME_RENDER_TIMEOUT_MS` → the slot shows the empty bar.
- My ads draws each own HTML ad in the same frame, scaled down (`src/features/myAds/components/HtmlAdThumb.tsx`). It asks `GET /api/adserver/line-items/:id/preview`, not `/api/bid`, and reports nothing, so looking is not an impression.
- For creative scripts, `location` is `/ad-frame.html`, not `about:srcdoc`.
- Expected console error: `Failed to read the 'cookie' property … sandboxed`. It is Adtelligent's `sync.js` inside the frame; because of it their user sync does not run. Do not fix, see [PREBID_RESEARCH.md](./PREBID_RESEARCH.md#note-the-sandboxed--cookie-console-error-is-expected).
- A new bidder: its hosts are needed in `connect-src` of the site's CSP (today `ghb`, `ghb1`, `ghb2.adtelligent.com` and `adapter.bidmatic.io`).
- The `/create-lineitem` form page gets its CSP and `X-Frame-Options` only from the backend (`pageCsp` in `security-headers.plugin.ts`: a script nonce per response, `frame-ancestors 'self'`, `SAMEORIGIN`). `vercel.json` sets neither for that path on purpose: Vercel replaces a header the site sets on a proxied path, so a copy there would win and could not carry the nonce. A change to the policy is made in the backend only. `npm run check:headers` with `BACKEND_COOKIE` checks that the nonce policy reaches the form through the site.
