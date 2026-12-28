# Prebid.js bundle

The site loads Prebid.js first-party from `/prebid/prebid.js`, only on pages with auction slots: `ensurePrebid`
in `modules/prebid.auction.js` adds the script tag when the first auction needs it (`index.html` does not
include it, so sign-in, sign-up, Privacy, 404, Stats, Create ad and My ads never download it; their house
slots ask only the own ad server).
When the first page is the feed, an article or About, `src/main.tsx` starts the download early with a
`<link rel="preload" as="script">` (`src/lib/ads/preload.ts`), so the file is ready when the ad boot
adds its tag. It is added after the main bundle has run: a preload sent with the HTML competed with that
bundle and delayed the first screen on slow networks. Advertise has auction slots but no early download:
on a slow phone it delayed the page's main text, so there Prebid waits for the ad boot.
That file is a committed build artifact, [`public/prebid/prebid.js`](../../public/prebid/prebid.js).
It is not produced by `npm run build` and does not come from npm: the npm package `prebid.js` ships
sources and chunks, not a ready bundle, so the project has no Prebid dependency.

`src/test/prebidBundle.test.ts` compares the committed file with this page. If the file changes and
this page does not, the unit tests fail. `src/test/pokhvalenkoAdapterBundle.test.ts` runs real auctions
with our own adapter in the committed file ([adapter doc](POKHVALENKO_ADAPTER.md#tests)).

## Committed bundle

| Field                      | Value                                                                                                                                                                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prebid version             | 10.11.0-pre                                                                                                                                                                                                                                                            |
| Source                     | fork [`Opokhvalenko/Prebid.js`](https://github.com/Opokhvalenko/Prebid.js) @ [`f8d46ac`](https://github.com/Opokhvalenko/Prebid.js/commit/f8d46acaad9bb6834714d3f66cf2136c9421b5fe) (the merge that added `pokhvalenkoBidAdapter`; `package.json` version 10.11.0-pre) |
| Build date (bundle header) | 2026-12-22                                                                                                                                                                                                                                                             |
| Size                       | 259685 bytes                                                                                                                                                                                                                                                           |
| SHA-256                    | `0753ee9e0c8b316483e2669d98806475bc669a87000bfa12e896719c11e9cdde`                                                                                                                                                                                                     |

Modules: adtelligentBidAdapter, bidmaticBidAdapter, pokhvalenkoBidAdapter, prebidServerBidAdapter, appnexusBidAdapter, sizeMappingV2, consentManagementTcf, consentManagementUsp, consentManagementGpp, schain, priceFloors

The bundle has no `debugging` module (rebuilt without it on 2026-12-22 with Node 20.20.0; the fork's `.nvmrc` asks for 20.13.1):
`pbjs.setConfig({ debug })` in `modules/prebid.auction.js` is core config and works without it.

`pokhvalenkoBidAdapter` exists only in the fork ([adapter doc](POKHVALENKO_ADAPTER.md)).
The other modules are standard Prebid modules.

## Rebuild

Prebid's own toolchain builds the bundle (Node version from the fork's `.nvmrc`). Run it outside this repo:

```bash
git clone https://github.com/Opokhvalenko/Prebid.js.git prebid-fork
cd prebid-fork
git checkout f8d46acaad9bb6834714d3f66cf2136c9421b5fe
npm ci
npx gulp build --modules=adtelligentBidAdapter,bidmaticBidAdapter,pokhvalenkoBidAdapter,prebidServerBidAdapter,appnexusBidAdapter,sizeMappingV2,consentManagementTcf,consentManagementUsp,consentManagementGpp,schain,priceFloors
cp build/dist/prebid.js ../adtell-react-app/public/prebid/prebid.js
```

Then, in this repo:

1. `shasum -a 256 public/prebid/prebid.js` and `wc -c public/prebid/prebid.js`, then update the table and the
   module list above (copy the `Modules:` line from the bundle header).
2. `npm run test:run` (the bundle test reads the new values; the adapter test must pass on the new file) and
   `npm run test:e2e:build && npm run test:e2e` (the Ad Demo auction spec).
3. Check a preview deploy: the ad slots fill and the console has no Prebid errors.

A rebuild gives a different SHA-256 even from the same commit (toolchain and date in the header), so
this page records the hash of the committed file, not of a reference build.

## Known gaps

- The committed bundle is a pre-release (`10.11.0-pre`), not a Prebid release.
- `npm audit` and Dependabot cannot see the vendored file, so Prebid advisories must be checked by hand
  against the version above.
- The Google Publisher Tag loader (`securepubads.g.doubleclick.net`) has no Subresource Integrity hash:
  Google changes that file without versioning it, so a pinned hash would break the ads. The Content
  Security Policy in `vercel.json` allows scripts from any `https:` origin (ad tech loads scripts from
  many hosts), so it does not narrow this either; the ad creatives themselves run in sandboxed iframes.
