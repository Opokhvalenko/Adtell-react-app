# Own Prebid bidder adapter: `pokhvalenko`

A Prebid.js bidder adapter written as a course exercise. It lives in a Prebid.js fork, not in this
repo, and is compiled into the Prebid bundle the site loads.

## Where it lives

| What                               | Where                                                                                                                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adapter source                     | [`modules/pokhvalenkoBidAdapter.js`](https://github.com/Opokhvalenko/Prebid.js/blob/f8d46acaad9bb6834714d3f66cf2136c9421b5fe/modules/pokhvalenkoBidAdapter.js) in the fork `Opokhvalenko/Prebid.js`                                                     |
| Unit tests (Prebid's mocha runner) | [`test/spec/modules/pokhvalenkoBidAdapter_spec.js`](https://github.com/Opokhvalenko/Prebid.js/blob/f8d46acaad9bb6834714d3f66cf2136c9421b5fe/test/spec/modules/pokhvalenkoBidAdapter_spec.js): `isBidRequestValid`, `buildRequests`, `interpretResponse` |
| Bidder doc page                    | [`dev-docs/bidders/pokhvalenko.md`](https://github.com/Opokhvalenko/Prebid.js/blob/e74f63d/dev-docs/bidders/pokhvalenko.md)                                                                                                                             |
| Pull request                       | [Opokhvalenko/Prebid.js#1](https://github.com/Opokhvalenko/Prebid.js/pull/1), merged 28.09.2025                                                                                                                                                         |
| In this repo                       | compiled into [`public/prebid/prebid.js`](../../public/prebid/prebid.js) (Prebid 10.11.0-pre, module `pokhvalenkoBidAdapter`, together with `adtelligentBidAdapter` and `bidmaticBidAdapter`)                                                           |

## Tests

| Where                                                                                                                          | What it tests                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The fork, Prebid's mocha runner (`gulp test --file test/spec/modules/pokhvalenkoBidAdapter_spec.js`)                           | the adapter source, function by function                                                                                                                                                                                                                                                                     |
| This repo, [`src/test/pokhvalenkoAdapterBundle.test.ts`](../../src/test/pokhvalenkoAdapterBundle.test.ts) (Vitest, runs in CI) | the adapter **as compiled into `public/prebid/prebid.js`**: the test loads that file into jsdom and runs real Prebid auctions through the public API (`addAdUnits`, `requestBids`) against a stub server, checking every row of this page: valid bids, the request, the response mapping and the error cases |

The fork's tests are not copied here: a copy would test the copy, not the code the site ships.
Run this repo's test with `npx vitest run src/test/pokhvalenkoAdapterBundle.test.ts`.

## How it works

Built on Prebid's `registerBidder` (bidder factory).

|             |                                                                                                                                                                |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bidder code | `pokhvalenko`                                                                                                                                                  |
| Media types | banner                                                                                                                                                         |
| Params      | `aid` (required). `isBidRequestValid` passes any truthy value; a bid with no `aid`, `aid: 0` or no `params` is left out of the request. The demo uses a number |
| Request     | one `POST` to `https://prebid.pokhvalenko.ua/auction`, `Content-Type: application/json`, `withCredentials: true`                                               |
| Response    | a JSON array of bids; anything else means no bids                                                                                                              |

Request body:

```json
{
	"auctionId": "…",
	"referer": "https://page.example/",
	"gdpr": { "gdprApplies": true, "consentString": "…" },
	"usp": "1YNN",
	"bids": [
		{
			"bidId": "…",
			"adUnitCode": "ad-top",
			"sizes": [[300, 250]],
			"params": { "aid": 350975 },
			"transactionId": "…"
		}
	]
}
```

`gdpr` and `usp` are the consent objects Prebid passes to the adapter, forwarded as they are (or `null`).
`transactionId` is `null` unless the page turns transaction ids on (`pbjs.setConfig({ enableTIDs: true })`).

Response mapping (`interpretResponse`), one Prebid bid per array item:

| Server field                  | Prebid bid field         | Default              |
| ----------------------------- | ------------------------ | -------------------- |
| `bidId` / `requestId`         | `requestId`              | —                    |
| `cpm`                         | `cpm`                    | `0`                  |
| `w` / `width`, `h` / `height` | `width`, `height`        | —                    |
| `adm` / `ad`                  | `ad`                     | —                    |
| `ttl`                         | `ttl`                    | `300`                |
| `crid` / `creativeId`         | `creativeId`             | `"pokhvalenko-crid"` |
| `cur`                         | `currency`               | `"USD"`              |
| `adomain`                     | `meta.advertiserDomains` | `[]`                 |

`netRevenue` is always `true`. If an item has no size and the ad unit has only one, Prebid core takes that size. A `cpm` of `0` never wins: Prebid leaves zero-CPM bids out of winners and targeting unless `allowZeroCpmBids` is set.

## Status in the demo

- **Compiled in, not requested.** The live demo's ad units ask `adtelligent`, and the 300×250
  slots `ad-right-bidmatic` and `ad-mobile-bidmatic` also `bidmatic` (`biddersForUnit` in [`modules/prebid.auction.js`](../../modules/prebid.auction.js)).
  `pokhvalenko_local` appears in that file only as the `POKH_ALIAS` constant, as a preferred-bidder
  name and in the `userSync` filter. None of these registers a bidder or
  alias, so it never gets a request.
- **No server behind it.** `prebid.pokhvalenko.ua` is a placeholder host (it does not resolve).
  Adding the bidder to an ad unit would only produce a `bidderError`. Making it real needs an
  endpoint that answers with the response shape above.
- **Doc page matches the code** since [`e74f63d`](https://github.com/Opokhvalenko/Prebid.js/commit/e74f63d)
  (09.12.2026): it marks US Privacy as supported and TCF EU, schain, GPP and Topics as not, and says the
  endpoint is a placeholder with no server behind it. «TCF EU: not supported» there means no GVL id: the
  adapter still forwards the GDPR consent Prebid gives it, as the request body above shows.
- How the bundle itself is built (Prebid version, module list, checksum) is documented separately
  with the bundle rebuild.

See also: [Prebid research](PREBID_RESEARCH.md) for how this demo picks and renders winners.
