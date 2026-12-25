# Research: showing ads through Prebid + Google, using **only Google APIs**

> **Research, not what the live site runs.** The live site does not load GPT or Google Ad Manager:
> its CSP in `vercel.json` has no Google ad hosts, and `VITE_ENABLE_GAM` is `false` in
> `.env.example`. The optional GAM mode lives in `modules/google.only.js` and in the GPT branch of
> `modules/prebid.auction.js` (see [Optional GAM mode](README.md#optional-gam-mode)).

## TL;DR

The only official client-side way to show an ad from Google Ad Manager (GAM) is **through GPT (Google Publisher Tag)**.
Flow: **Prebid** runs the auction → writes the `hb_*` keys into GPT → **GPT** makes the network request and renders.
Calling `gampad/ads` directly over REST/HTTP without GPT is not supported (CORS, cookies, policies).

---

## Goal

Confirm that ads can be shown in **Prebid + GAM** mode while calling **only Google's methods** to request and render them, and write down the smallest working code and flow.

---

## Findings

- **Showing an ad → GPT only**: the `googletag.*` methods (load the library, define slots, `pubads().refresh()`).
- **Ad Manager API / AdSense API** are for setup and reporting; they do **not** return creatives for rendering in the browser.
- **Direct fetches to `gampad/ads`** are not meant for clients (CORS, and the required cookies and signatures are missing).
- So the **right flow** is:
  1. `googletag.defineSlot(...)`, `pubads.disableInitialLoad()` (when used with Prebid), `enableSingleRequest()`.
  2. `pbjs.requestBids(...)`.
  3. `pbjs.setTargetingForGPTAsync()` → writes `hb_*` into GPT.
  4. `googletag.pubads().refresh()` → **the only call that makes the network request and renders**.

---

## Minimal code (for the demonstration)

> This snippet is a demo for the research. In the app, the same flow lives in the ad modules.

```html
<div id="ad-top" style="min-height:50px"></div>
<div id="ad-side" style="width:300px;height:600px"></div>

<script>
  // 1) Google Publisher Tag: Google's ONLY way to show an ad
  window.googletag = window.googletag || { cmd: [] };
  (function loadGPT() {
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';
    document.head.appendChild(s);
  })();

  // 2) Slots are defined through GPT only
  googletag.cmd.push(() => {
    const pubads = googletag.pubads();
    pubads.disableInitialLoad();        // needed with Prebid (wait for hb targeting)
    pubads.enableSingleRequest();
    pubads.setCentering(true);

    // Page-level targeting (example)
    pubads.setTargeting('site', location.hostname);
    pubads.setTargeting('section', location.pathname.replace(/\//g, '_') || 'home');

    // Slots
    googletag.defineSlot('/1234567/ad-top',
      [[970,90],[728,90],[468,60],[320,50]],
      'ad-top'
    )?.addService(pubads).setTargeting('pos','top');

    googletag.defineSlot('/1234567/ad-side',
      [[300,600],[300,250]],
      'ad-side'
    )?.addService(pubads).setTargeting('pos','side');

    // Render event log (for debugging and the fallback)
    pubads.addEventListener('slotRenderEnded', (ev) => {
      console.log('[GAM] slotRenderEnded', ev.slot.getSlotElementId(), ev);
      // ev.isEmpty === true → show a house or grey banner (the module does this)
    });

    googletag.enableServices();
    googletag.display('ad-top');
    googletag.display('ad-side');
  });

  // 3) Prebid: auction → targeting → refresh in GPT
  window.pbjs = window.pbjs || { que: [] };
  pbjs.que.push(() => {
    pbjs.addAdUnits([
      { code:'ad-top',  mediaTypes:{banner:{sizes:[[970,90],[728,90],[468,60],[320,50]]}}, bids:[/* bidders */] },
      { code:'ad-side', mediaTypes:{banner:{sizes:[[300,600],[300,250]]}},                bids:[/* bidders */] },
    ]);

    pbjs.requestBids({
      adUnitCodes: ['ad-top','ad-side'],
      timeout: 2000,
      bidsBackHandler() {
        pbjs.setTargetingForGPTAsync();                 // writes hb_* into GPT
        googletag.cmd.push(() => googletag.pubads().refresh()); // ONLY GPT requests and renders
      },
    });
  });
</script>
```
