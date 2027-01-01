# AdTell — news with a live ad auction

[![CI](https://github.com/Opokhvalenko/Adtell-react-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Opokhvalenko/Adtell-react-app/actions/workflows/ci.yml)

A news application with a built-in advertising platform: a Prebid.js auction in the browser, AdTell's own ad server for direct-sold ads, an analytics dashboard and user accounts.

**Why I built it.** It started as an internship task: a news site that earns from a real header-bidding auction, plus the advertiser's side (create an ad, see its stats). I wanted to learn how ad tech works end to end, from the bid request to the counted impression, and to keep it fast and safe while third-party code runs on the page.

## Demo

[Live Demo](https://adtell-react-app.vercel.app/) | [API Docs](https://adtell-api.onrender.com/docs) | [Backend Repo](https://github.com/Opokhvalenko/addtell-parser)

To look around without registering, press **Try the demo account**: it is in the header (on narrow windows and touch screens, behind the menu button), on the **Sign in** page above the form, and in the **Sign up** form. The server signs you into a shared demo account, no password needed.

The demo account is shared and public: do not store anything private in it. At each demo sign-in the server tries, for up to a few seconds, to put the sample ads and saved views back, to remove visitors' ads and views older than 2 hours, and to make room for the samples by removing the oldest ones; if that fails, it signs you in anyway.

> **Note:** Disable your ad blocker to see the ad auction in action.
> The backend runs on Render's free plan and sleeps when idle: the first request after a quiet spell can take up to about a minute (measured 25–62 s, December 2026).

The UI is in English only; translations (i18n) are out of scope for this demo.

## Screenshots

![News feed, light theme](screenshots/feed-light.png)

<details>
<summary>More screenshots (10 total)</summary>

### News and ad auction

| Page                 | Screenshot                                                               |
| -------------------- | ------------------------------------------------------------------------ |
| Feed (dark)          | ![Feed, dark theme](screenshots/feed-dark.png)                           |
| Feed (phone, 375 px) | <img src="screenshots/feed-phone.png" alt="Feed on a phone" width="300"> |
| Article              | ![Article page](screenshots/article.png)                                 |
| Ad Demo (light)      | ![Ad Demo, light theme](screenshots/ad-demo-light.png)                   |
| Ad Demo (dark)       | ![Ad Demo, dark theme](screenshots/ad-demo-dark.png)                     |

### Advertiser tools (demo account)

| Page      | Screenshot                                   |
| --------- | -------------------------------------------- |
| Stats     | ![Stats dashboard](screenshots/stats.png)    |
| Create ad | ![Create ad form](screenshots/create-ad.png) |
| My ads    | ![My ads list](screenshots/my-ads.png)       |

### Sign in

| Page    | Screenshot                             |
| ------- | -------------------------------------- |
| Sign in | ![Sign in form](screenshots/login.png) |

</details>

## Tech Stack

**Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Headless UI
**State:** Zustand, TanStack Query
**Forms:** React Hook Form + Zod
**Ads:** Prebid.js (own bundle built in a fork; it includes my own bidder adapter, which the live site does not ask), virtual modules
**Monitoring:** Sentry (error monitoring only: no session replay, no tracing)
**Testing:** Vitest, React Testing Library, Playwright (e2e)
**Code Quality:** Biome, Husky
**Deploy:** Vercel (FE), Render (BE)

## Features

- **Header Bidding** — Prebid.js auction with two live demand partners on test accounts, Adtelligent on every slot and Bidmatic on one 300×250 slot of each page; line items from AdTell's own ad server outrank them (see [what is real and what is demo](#ads-what-is-real-and-what-is-demo))
- **Virtual Modules** — Vite virtual modules for dynamic ad system loading (`virtual:ads-config`, `virtual:ads-module`, `virtual:ads-analytics`, `virtual:ads-bridge`)
- **Ad Slot Management** — responsive auction slots (top banner, sidebars, mobile) on the feed, article pages, About and Advertise, and on Ad Demo (`/ads/demo`) with manual refresh and no timer; sign-in, sign-up, Privacy, 404, Stats, Create ad and My ads show two slots from AdTell's own ad server only and never download Prebid
- **Ad Demo** — one click from the front page; the page runs an auction when it opens and "Run again" runs another; the two slots it fills are under the auction; see bids, wins, an event log in plain words and the average winning CPM, which counts AdTell's own direct-sold wins (marked "Direct") like any other, so it can read 0.00; a note below the bids says why a cheaper bid can win; apart from the auction, "Load a Google test ad" shows one ad from Google's public sample unit (see [Ads: what is real](#ads-what-is-real-and-what-is-demo))
- **Auction Debug Page** (development builds only) — real-time auction logs, bid responses, CPM tracking
- **Stats Dashboard** — totals first (auctions, bids, wins, eCPM, revenue), then events, wins and eCPM by day in a chart (Recharts), then filters by value and a table grouped by day, hour, event, adapter, creative or CPM (two-line rows on phones) with the names of your own ads; a view kept in the address, CSV export of the table's first 1,000 rows, and saved views
- **Create ad** and **My ads** — create a line item, then list, pause, resume or delete your own ads; each shows a small preview, its price, countries and daily cap, and a link to its rows on Stats
- **Advertise page** — public page with the ad formats and audience totals
- **Authentication** — login/register, session in httpOnly cookies refreshed once on 401, protected routes, auth state hydration
- **Who can open what** — public: feed, article pages (`/news/:id`), Advertise, Ad Demo, About, Privacy, login, register; sign-in needed: Create ad, My ads, Stats
- **Privacy** — `/privacy` lists what the app stores and shares. The demo has no real consent management: a stub tells ad partners that GDPR does not apply; a production site needs a real CMP
- **News Feed** — article list and full article pages with points, comments, a link to the Hacker News discussion and the next stories; a picture shown smaller than it is opens at full size
- **Dark/Light Theme** — toggle with Tailwind CSS class-based dark mode
- **Error Monitoring** — Sentry with error boundaries and PII scrubbing; off when `VITE_SENTRY_DSN` is empty
- **Security Headers** — strict CSP on the site pages (no `unsafe-inline`); creatives run in a sandboxed frame page with its own policy
- **Code Splitting** — lazy-loaded routes, vendor chunk splitting, Brotli compression

## How it fits together

```mermaid
flowchart LR
    B["Browser: React app"]
    subgraph Vercel
        S["Static files: app, /prebid/prebid.js, /ad-frame.html"]
        R["Rewrites: /api, /create-lineitem, /public<br/>middleware adds edge secret + visitor IP + country"]
    end
    subgraph Render
        A["Fastify API"]
    end
    DB[("MongoDB")]
    N["News sources"]
    ADT["Adtelligent bid server<br/>ghb*.adtelligent.com"]
    BDM["Bidmatic bid server<br/>adapter.bidmatic.io"]
    F["Sandboxed creative frame<br/>/ad-frame.html"]
    G["Google ad page<br/>adtell-ads.vercel.app/google-ad.html"]
    GGL["Google ad servers<br/>public sample unit"]
    SEN["Sentry"]

    B --> S
    B -- "feed, auth, /api/bid,<br/>/api/analytics/events" --> R
    R --> A
    A --> DB
    A -- "feed refresh" --> N
    B -- "Prebid bid requests" --> ADT
    B -- "Prebid bid requests<br/>(one 300×250 slot)" --> BDM
    B -- "winning creative<br/>via MessagePort" --> F
    B -- "error reports" --> SEN
    B -- "frame, only after the click<br/>on Ad Demo" --> G
    G -- "GPT ad request" --> GGL
```

- Besides the site's own origin, the browser calls only Adtelligent and Bidmatic (bid requests), Sentry (error reports, when `VITE_SENTRY_DSN` is set) and, after the click on Ad Demo, the Google ad page on the second address, which calls Google; creatives, which run in the sandboxed frame, may call and load other hosts, and article images load from other hosts. The feed's pictures come resized from Vercel's image service, which may resize only `/api/feed-images/<story id>` of the backend (`images` in `vercel.json`); when it fails, the browser loads the picture from the news site. Vercel rewrites `/api`, `/public` and the backend-rendered `/create-lineitem` page to the API, so the session cookies stay first-party; `middleware.ts` adds a shared secret and the visitor's IP on those paths only.
- The session lives in HttpOnly cookies (no token in `localStorage`); `src/lib/http.ts` refreshes it once on a 401.
- The Prebid auction runs only on the feed, the article pages, About, Advertise and Ad Demo; sign-in, sign-up, Privacy, 404, Stats, Create ad and My ads ask only the own ad server (`modules/houseAds.js`). The ad code in `modules/*.js` is plain JavaScript: Vite picks the module by `VITE_ADS_MODULE` and serves it as `virtual:ads-*`, and `checkJs` is off in `tsconfig.app.json`, because most of it drives Prebid's and GPT's untyped globals. Unit tests cover it instead (`src/features/ads/*.test.ts*`, `src/test/*Bundle.test.ts`).

## Ads: what is real and what is demo

**Real**

- The Prebid.js auction runs in your browser, from an own bundle built in a [Prebid fork](docs/ads/PREBID_BUNDLE.md).
- Bid requests go to Adtelligent's bid server (account `aid 350975`) from every auction slot.
- One 300×250 slot of each auction page also asks Bidmatic (right of the text from 1280 px; below that inside the feed on the front page and under the page elsewhere; under the banner on Ad Demo at any width), with the test `source 886409` from Prebid's docs. Checked on 2026-12-27 from a local build at 1440 px: it answered with a 300×250 test bid at CPM 0.20, and its ad server set a `vmuid` cookie for about 3 months, which the browser sent back with the next bid request (Adtelligent's cookie too). Checked again on 2026-12-28 from a local build at 375 px on the front page, a story, About and Advertise: one request each, for the inline slot, and a 300×250 test ad was drawn at CPM 0.08–0.18.
- **Google test ad on Ad Demo**, apart from the auction. "Load a Google test ad" frames `public/google-ad.html`, which loads Google's tag (GPT) with Google's public sample unit `/6355419/Travel/Europe/France/Paris`, non-personalised; nothing goes to Google before the click.
  - Why a second address: GPT does not run in the creative sandbox (first trial, 2026-12-27: without `allow-same-origin` it threw `SecurityError` and drew nothing), and `allow-same-origin` on the site's own origin would give Google's script the site's cookies and storage. So the page is served from `adtell-ads.vercel.app`, a second address of the same Vercel project. There every other path redirects to the site (`vercel.json`), and the page loads Google only in a frame on that address; its CSP lets only the site frame it.
  - Checked on 2026-12-27 in Chromium, with the local build answering on both addresses: an ad was drawn, "Refresh the Google ad" drew a new one, and Google set `__gads` and `__gpi` (adtell-ads.vercel.app) and `IDE` (doubleclick.net) for about 13 months. Nothing found in Google's terms allows or forbids using the sample unit.
- AdTell's own ad server (`/api/bid`) has a house ad for every slot size the site uses, and ads you create on **Create ad** are line items there too. Its bid always wins over Prebid's, like a direct deal, even when a partner bids more, so a visitor mostly sees AdTell's own ads; a partner's creative shows only when the own server has no bid for that slot, or none arrives within 2 seconds.
- An impression and a win count only after the sandboxed frame reports the creative as drawn; **Stats** is built from those events.

**Demo or not active**

- No money moves: no advertiser pays and the site earns nothing.
- The bundle also holds my own bidder adapter (`pokhvalenko`); the live ad units never ask it ([why](docs/ads/POKHVALENKO_ADAPTER.md#status-in-the-demo)).
- Consent is a stub that tells partners GDPR does not apply; a real site needs a consent platform (see **Privacy** under Features).
- The shared demo account is reset at each demo sign-in (see [Demo](#demo)).

## Architecture

```
src/
├── components/        # Shared UI (Header, Footer, ReaderLayout, AdvertiserLayout, ads/, form/, nav/, ui/)
├── config/            # App constants (timing, analytics)
├── edge/              # Edge secret helper for the Vercel middleware
├── features/          # Feature modules
│   ├── auth/          # Login, Register, validation schemas
│   ├── news/          # Feed, ArticlePage
│   ├── ads/           # AdDemo, AdsDebugPage, AuctionStats, CreateAdShadow, DemoSlots
│   ├── advertise/     # Public Advertise page
│   ├── myAds/         # My ads page
│   └── stats/         # Stats dashboard (hooks, components, utils)
├── lib/               # Core utilities
│   ├── ads/           # Ad boot flag, ad UID, window bridge
│   ├── api.ts         # API client
│   ├── http.ts        # fetch with cookies, one session refresh on 401
│   ├── apiBase.ts     # Same-origin /api base
│   └── sentry.ts      # Sentry initialization
├── store/             # Zustand stores (auth, theme)
├── routes/            # AppRoutes with auth guards
├── reporting/         # ErrorBoundary, error reporting
└── types/             # TypeScript definitions, virtual module types

modules/                # Ad modules, bundled by Vite through the virtual:ads-* modules
├── prebid.auction.js   # Prebid.js auction orchestration (sandboxed ad rendering)
├── ownAdServer.js      # Direct-sold line items from the own ad server (/api/bid)
├── houseAds.js         # House slots on form and account pages: own ad server only, no Prebid
├── adFrame.js          # Sandboxed creative frame, shared by the auction and the house slots
├── adWins.js           # Win report to Ad Demo's log and the stats, shared by both
├── google.only.js      # Google GAM integration
├── analytics.module.js # Ad event queue, sent in batches to the backend
├── ads.css             # Slot layout shared by the ad modules
└── prebid.ads.css      # Prebid-only slot and frame rules

config/                  # Build helpers (vendor chunks, type checker, vercel.json headers in preview)
middleware.ts            # Vercel middleware: adds the edge secret, the visitor IP and country to backend requests
scripts/                 # Build checks and manual live checks
e2e/                     # Playwright tests (mocked API)
public/prebid/prebid.js  # Prebid.js 10.11.0-pre bundle built from the fork, committed (see docs/ads/PREBID_BUNDLE.md)
public/ad-frame.html     # Sandboxed page the creatives run in, with its own CSP (see docs/ads/README.md)
public/google-ad.html    # Google test ad page: loads Google only in a frame on adtell-ads.vercel.app (see docs/ads/README.md)
```

Ads deep dives: [How the ad modules work](docs/ads/README.md) · [Prebid bundle: source, hash, rebuild](docs/ads/PREBID_BUNDLE.md) · [Prebid research](docs/ads/PREBID_RESEARCH.md) (`bidWon` and `getHighestCpmBids` vs `onEvent('bidResponse')`) · [Own bidder adapter](docs/ads/POKHVALENKO_ADAPTER.md).

## Getting Started

Needs Node 22 (22.22.2 or newer), the version CI and Vercel use. Start the [backend](https://github.com/Opokhvalenko/addtell-parser) first (by default on `http://localhost:3000`), or the `/api` calls fail.

```bash
git clone https://github.com/Opokhvalenko/Adtell-react-app.git
cd Adtell-react-app
npm install
cp .env.example .env
npm run tw:build   # builds src/tailwind.css (git-ignored); or `npm run tw:dev` in a second terminal
npm run dev
```

## Environment Variables

Copy `.env.example` to `.env`. The main ones:

```env
VITE_API_TARGET=http://localhost:3000  # backend the dev server and `vite preview` proxy /api to
VITE_ENABLE_ADS=true                   # start ads on page load; unset = true, other values = off
VITE_ADS_MODULE=prebid                 # prebid | google; empty = ads off
VITE_ENABLE_REPORTING=true             # send ad events, show the Stats link; unset = off
VITE_ADS_DEBUG=true                    # debug page, development builds only
VITE_SENTRY_DSN=                       # optional; empty = Sentry off; read at build time
```

In production the app calls `/api` on its own domain, and Vercel rewrites it to the backend. `VITE_DEV_API_ORIGIN` makes a development build call another backend directly instead of the proxy (that backend then needs CORS and cookies for your origin).

See `.env.example` for all options (ad adapters, analytics, Sentry source maps).

`VITE_ENABLE_PREBID`, `VITE_ENABLE_ADTELLIGENT` and `VITE_ADTELLIGENT_AID` are gone: the app never used them. `VITE_ENABLE_BIDMATIC`, `VITE_BIDMATIC_SOURCE` and `VITE_BIDMATIC_SPN` are gone too: Bidmatic's test source is a constant in `modules/prebid.auction.js`. If your `.env` or the Vercel project still sets them, you can delete them.

## Scripts

Main scripts; all of them are in `package.json`.

```bash
npm run dev                 # Start dev server (port 5173)
npm run build               # Production build (runs tw:build first)
npm run preview             # Serve the production build, with the vercel.json headers
npm test                    # Unit tests in watch mode
npm run test:run            # Unit tests, one run
npm run test:coverage       # Unit tests with coverage
npm run test:e2e:build      # Production build for e2e
npm run test:e2e            # Playwright e2e (after test:e2e:build)
npm run check               # Type check + Biome
npm run check:build         # Checks the built dist/ (CSP hashes and more)
BASE_URL=https://<site> npm run check:headers  # Checks a deployed site's headers against vercel.json
npm run lint                # Biome lint
npm run format              # Biome format
npm run type-check          # TypeScript check
ANALYZE=true npm run build  # Bundle analysis: writes stats.html, opens a browser unless CI=1
```

## License

MIT
