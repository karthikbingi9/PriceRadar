# PriceRadar — Intelligent E-Commerce Price Tracking Platform

PriceRadar is an Indian e-commerce price tracking, comparison, and deal-scoring web application built with React 19, TypeScript, Tailwind CSS v4, Recharts, Express, and Firebase (Authentication & Firestore).

## Key Features
- **Universal Search & SSRF-Safe URL Analysis**: Search by product name, brand, model number, ASIN, FSN, or validated `amazon.in` / `flipkart.com` URLs.
- **Strict Variant-Aware Price Comparison**: Never mixes 128GB vs 256GB or different colorways when comparing Amazon India and Flipkart offers.
- **Interactive Historical Price Charts**: Supports `7D`, `30D`, `90D`, `180D`, `1Y`, and `All Time` windows, displaying missing observation gaps transparently without fabricating prices.
- **Transparent PriceRadar Deal Score (0–100)**: Discloses its 4 weighted inputs (Historical Range Position 35%, Discount vs Observed Average 30%, Cross-Retailer Spread 15%, Discount Authenticity & Volatility 20%).
- **Personal Watchlist, Price Drop Alerts & Notifications**: Backed by Firebase Google Sign-In and Firestore security rules (`firestore.rules`), with local preview fallback when unauthenticated.
- **Apple-Inspired Liquid Glass UI**: Full Light/Dark theme support, responsive mobile dock, keyboard `/` search shortcut, and `prefers-reduced-motion` accessibility compliance.

## Local Development & Verification
```bash
npm install
npm test
npm run lint
npm run build
npm run dev
```

## Authorized Retailer Integrations & Demonstration Mode
Live product synchronization requires authorized API credentials configured in `.env`:
- **Amazon India**: `AMAZON_PARTNER_TAG`, `AMAZON_ACCESS_KEY`, `AMAZON_SECRET_KEY` (PA-API 5.0 / Creators API)
- **Flipkart**: `FLIPKART_AFFILIATE_ID`, `FLIPKART_AFFILIATE_TOKEN`

When these credentials are absent, PriceRadar operates transparently in **Illustrative Demonstration Mode** and never scrapes protected pages or bypasses CAPTCHAs.

## Deployment & Operations
- Containerized production setup: `docker compose up -d --build` (includes `app`, `postgres`, `redis`, `nginx`, `prometheus`).
- CI/CD configs: `Jenkinsfile` and `.github/workflows/ci.yml`.
- Operational docs & audit assessment: see `docs/PRODUCTION_GUIDE.md` and `AUDIT_REPORT.md`.
