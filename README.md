# AdTell — News App with Ad Auction System

A news application with a built-in programmatic advertising platform. Features real-time header bidding via Prebid.js, multi-adapter auction system, analytics dashboard, and full user authentication.

## Demo

[Live Demo](https://adtell-react-app.vercel.app/) | [API Docs](https://adtell-api.onrender.com/docs) | [Backend Repo](https://github.com/Opokhvalenko/addtell-parser)

To look around without registering, open **Login** and press **Try the demo account** — the server signs you into a shared demo account, no password needed.

> **Note:** Disable your ad blocker to see the ad auction system in action.
> Backend is hosted on Render free tier — first request may take up to 5 minutes to wake up.

### Test Credentials

| Email               | Password |
| ------------------- | -------- |
| john.doe@adtell.com | pass6834 |

## Screenshots

![News Feed — light theme](screenshots/feed-light.png)

<details>
<summary>More screenshots (9 total)</summary>

### News Feed & Ad Auction

| Page            | Screenshot                                      |
| --------------- | ----------------------------------------------- |
| Feed (light)    | ![Feed light](screenshots/feed-light.png)       |
| Feed (dark)     | ![Feed dark](screenshots/feed-dark.png)         |
| Ad Demo (light) | ![Ad Demo light](screenshots/ad-demo-light.png) |
| Ad Demo (dark)  | ![Ad Demo dark](screenshots/ad-demo-dark.png)   |

### Analytics & Debug

| Page                   | Screenshot                                  |
| ---------------------- | ------------------------------------------- |
| Stats Dashboard (dark) | ![Stats](screenshots/stats-dark.png)        |
| Auction Debug (light)  | ![Debug light](screenshots/debug-light.png) |
| Auction Debug (dark)   | ![Debug dark](screenshots/debug-dark.png)   |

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
**Monitoring:** Sentry (errors, performance, session replay)
**Testing:** Vitest, React Testing Library
**Code Quality:** Biome, Husky
**Deploy:** Vercel (FE), Render (BE)

## Features

- **Header Bidding** — Prebid.js auction with multiple demand partners (Adtelligent, Bidmatic, custom adapters)
- **Virtual Modules** — Vite virtual modules for dynamic ad system loading (`virtual:ads-config`, `virtual:ads-module`, `virtual:ads-analytics`, `virtual:ads-bridge`)
- **Ad Slot Management** — responsive ad slots (top banner, sidebars, mobile) with auto-refresh
- **Auction Debug Page** — real-time auction logs, bid responses, CPM tracking
- **Analytics Dashboard** — stats with Recharts (pageLoad, auctionInit, bidWon events)
- **Authentication** — login/register with JWT, protected routes, auth state hydration
- **News Feed** — article list and full article pages
- **Dark/Light Theme** — toggle with Tailwind CSS class-based dark mode
- **Error Monitoring** — Sentry with custom error boundaries and session replay
- **Code Splitting** — lazy-loaded routes, vendor chunk splitting, Brotli compression

## Architecture

```
src/
├── components/        # Shared UI (Header, Footer, Layout, ads/, form/, ui/)
├── features/          # Feature modules
│   ├── auth/          # Login, Register, validation schemas
│   ├── news/          # Feed, ArticlePage
│   ├── ads/           # AdDemo, AdsDebugPage, AuctionStats, CreateAd
│   └── stats/         # Stats dashboard (hooks, components, utils)
├── lib/               # Core utilities
│   ├── ads/           # Ad UID, prebid analytics, window bridge
│   ├── analytics/     # Event reporter, queue, events
│   ├── api.ts         # API client with auth interceptor
│   └── sentry.ts      # Sentry initialization
├── store/             # Zustand stores (auth, theme)
├── routes/            # AppRoutes with auth guards
├── reporting/         # ErrorBoundary, error/analytics reporting
└── types/             # TypeScript definitions, virtual module types

modules/               # Ad modules, bundled by Vite through the virtual:ads-* modules
├── prebid.auction.js  # Prebid.js auction orchestration (sandboxed ad rendering)
├── ownAdServer.js     # Direct-sold line items from the own ad server (/api/bid)
├── google.only.js     # Google GAM integration
├── analytics.module.js
├── ads.css            # Slot layout shared by the ad modules
└── prebid.ads.css     # Prebid-only slot and frame rules

public/prebid/prebid.js  # Prebid.js 10.11 bundle built from the fork, committed (see docs/ads/PREBID_BUNDLE.md)
public/ad-frame.html     # Sandboxed page the creatives run in, with its own CSP (see docs/ads/README.md)
```

Ads deep dives: [Prebid bundle: source, hash, rebuild](docs/ads/PREBID_BUNDLE.md) · [Prebid research](docs/ads/PREBID_RESEARCH.md) (`bidWon` and `getHighestCpmBids` vs `onEvent('bidResponse')`) · [Own bidder adapter](docs/ads/POKHVALENKO_ADAPTER.md).

## Getting Started

```bash
git clone https://github.com/Opokhvalenko/Adtell-react-app.git
cd Adtell-react-app
npm install
npm run dev
```

## Environment Variables

Copy `.env.example` and configure:

```env
VITE_API_URL=http://localhost:3000
VITE_ENABLE_ADS=true
VITE_ADS_MODULE=prebid
VITE_ENABLE_PREBID=true
VITE_ADS_DEBUG=true
VITE_SENTRY_DSN=               # optional
```

See `.env.example` for all available options (ad adapters, analytics, Sentry).

## Scripts

```bash
npm run dev            # Start dev server (port 5173)
npm run build          # Production build
npm run preview        # Preview production build
npm test               # Run tests
npm run test:coverage  # Tests with coverage
npm run lint           # Biome lint
npm run format         # Biome format
npm run type-check     # TypeScript check
npm run build:analyze  # Bundle analysis (stats.html)
```

## License

MIT
