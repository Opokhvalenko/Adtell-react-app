# AdTell — News App with Ad Auction System

A news application with a built-in programmatic advertising platform. Features real-time header bidding via Prebid.js, multi-adapter auction system, analytics dashboard, and full user authentication.

## Demo

[Live Demo](https://adtell-react-app.vercel.app/) | [API Docs](https://adtell-api.onrender.com/docs) | [Backend Repo](https://github.com/Opokhvalenko/addtell-parser)

To look around without registering, press **Try the demo account**: it is in the header (on narrow windows and touch screens, behind the menu button), or in the **Sign in** and **Sign up** forms. The server signs you into a shared demo account, no password needed.

> **Note:** Disable your ad blocker to see the ad auction system in action.
> Backend is hosted on Render free tier — first request may take up to 5 minutes to wake up.

## Screenshots

![News Feed — light theme](screenshots/feed-light.png)

<details>
<summary>More screenshots (13 total)</summary>

### News Feed & Ad Auction

| Page            | Screenshot                                      |
| --------------- | ----------------------------------------------- |
| Feed (light)    | ![Feed light](screenshots/feed-light.png)       |
| Feed (dark)     | ![Feed dark](screenshots/feed-dark.png)         |
| Ad Demo (light) | ![Ad Demo light](screenshots/ad-demo-light.png) |
| Ad Demo (dark)  | ![Ad Demo dark](screenshots/ad-demo-dark.png)   |

### Analytics & Debug

| Page                             | Screenshot                                  |
| -------------------------------- | ------------------------------------------- |
| Stats Dashboard (dark)           | ![Stats](screenshots/stats-dark.png)        |
| Auction Debug, dev build (light) | ![Debug light](screenshots/debug-light.png) |
| Auction Debug, dev build (dark)  | ![Debug dark](screenshots/debug-dark.png)   |

### Auth & Validation

| Page                         | Screenshot                                                  |
| ---------------------------- | ----------------------------------------------------------- |
| Login                        | ![Login](screenshots/login.png)                             |
| Login (validation errors)    | ![Login validation](screenshots/login-validation.png)       |
| Register                     | ![Register](screenshots/register.png)                       |
| Register (validation errors) | ![Register validation](screenshots/register-validation.png) |

### Create Advertisement

| Page              | Screenshot                                          |
| ----------------- | --------------------------------------------------- |
| Create Ad (light) | ![Create Ad light](screenshots/create-ad-light.png) |
| Create Ad (dark)  | ![Create Ad dark](screenshots/create-ad-dark.png)   |

</details>

## Tech Stack

**Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Headless UI
**State:** Zustand, TanStack Query
**Forms:** React Hook Form + Zod
**Ads:** Prebid.js (own bundle with a custom bidder adapter, built in a fork), virtual modules
**Monitoring:** Sentry (error monitoring only: no session replay, no tracing)
**Testing:** Vitest, React Testing Library, Playwright (e2e)
**Code Quality:** Biome, Husky
**Deploy:** Vercel (FE), Render (BE)

## Features

- **Header Bidding** — Prebid.js auction with multiple demand partners (Adtelligent, Bidmatic, custom adapters)
- **Virtual Modules** — Vite virtual modules for dynamic ad system loading (`virtual:ads-config`, `virtual:ads-module`, `virtual:ads-analytics`, `virtual:ads-bridge`)
- **Ad Slot Management** — responsive ad slots (top banner, sidebars, mobile) on the feed and article pages only (none on Advertise, About, Privacy, 404 or sign-in, which then never download Prebid); manual refresh on Ad Demo (`/ads/demo`), no timer
- **Ad Demo** — run an auction on demand and see bids, wins and the average programmatic CPM; AdTell's own direct-sold wins are marked «Direct» and left out of the average
- **Auction Debug Page** (development builds only) — real-time auction logs, bid responses, CPM tracking
- **Stats Dashboard** — table, metric tiles, chart (Recharts), CSV export and saved views
- **Create ad** and **My ads** — create a line item, then list, pause, resume or delete your own ads
- **Advertise page** — public page with the ad formats and audience totals
- **Authentication** — login/register, session in httpOnly cookies refreshed once on 401, protected routes, auth state hydration
- **Who can open what** — public: feed, article pages (`/news/:id`), Advertise, About, Privacy, login, register; sign-in needed: Create ad, My ads, Ad Demo, Stats
- **Privacy** — `/privacy` lists what the app stores and shares. The demo has no real consent management: a stub tells ad partners that GDPR does not apply; a production site needs a real CMP
- **News Feed** — article list and full article pages
- **Dark/Light Theme** — toggle with Tailwind CSS class-based dark mode
- **Error Monitoring** — Sentry with error boundaries and PII scrubbing; off when `VITE_SENTRY_DSN` is empty
- **Security Headers** — strict CSP on the site pages (no `unsafe-inline`); creatives run in a sandboxed frame page with its own policy
- **Code Splitting** — lazy-loaded routes, vendor chunk splitting, Brotli compression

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
├── google.only.js      # Google GAM integration
├── analytics.module.js # Ad event queue, sent in batches to the backend
├── ads.css             # Slot layout shared by the ad modules
└── prebid.ads.css      # Prebid-only slot and frame rules

config/                  # Build helpers (vendor chunks, type checker, vercel.json headers in preview)
middleware.ts            # Vercel middleware: adds the edge secret and the visitor IP to backend requests
scripts/                 # Build checks and manual live checks
e2e/                     # Playwright tests (mocked API)
public/prebid/prebid.js  # Prebid.js 10.11.0-pre bundle built from the fork, committed (see docs/ads/PREBID_BUNDLE.md)
public/ad-frame.html     # Sandboxed page the creatives run in, with its own CSP (see docs/ads/README.md)
```

Ads deep dives: [Prebid bundle: source, hash, rebuild](docs/ads/PREBID_BUNDLE.md) · [Prebid research](docs/ads/PREBID_RESEARCH.md) (`bidWon` and `getHighestCpmBids` vs `onEvent('bidResponse')`) · [Own bidder adapter](docs/ads/POKHVALENKO_ADAPTER.md).

## Getting Started

Needs Node 22.12 or newer. Start the [backend](https://github.com/Opokhvalenko/addtell-parser) first (by default on `http://localhost:3000`), or the `/api` calls fail.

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

`VITE_ENABLE_PREBID`, `VITE_ENABLE_ADTELLIGENT` and `VITE_ADTELLIGENT_AID` are gone: the app never used them. If your `.env` or the Vercel project still sets them, you can delete them.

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
