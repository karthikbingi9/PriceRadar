# PriceRadar — Code Audit & Verification Report

## 1. Executive Summary
PriceRadar is a full-stack Indian e-commerce price tracking, historical analysis, and product comparison platform built with React 19, TypeScript, Tailwind CSS v4, Recharts, Framer Motion, Express, and Firebase (Authentication + Cloud Firestore). The UI implements an Apple-inspired Liquid Glass design across light and dark modes with strict accessibility contrast, reduced-motion support, and transparent pricing data handling.

## 2. Implemented & Verified in Current Environment
The following components, routes, and checks were built and executed directly against the codebase:

- **Shared Domain & Security Logic (`src/shared/`)**:
  - Integer-paise INR formatting (`formatINR`, `formatCompactINR`, `calculateDiscountPct`) avoiding floating-point rounding drift.
  - Strict variant matching (`areVariantsCompatible`) verifying `modelNumber`, `storage`, `ram`, and `color` isolation so distinct Apple/Samsung configurations are never mixed.
  - SSRF-safe URL validation (`validateAndParseProductUrl`) blocking localhost, private IPv4/IPv6 ranges, cloud metadata endpoints (`169.254.169.254`), and unapproved hosts while extracting Amazon ASINs and Flipkart PIDs.
  - Transparent 4-factor weighted Deal Score (0–100) (`analyzeVariantPricing`) with honest `null` observation handling (`Insufficient Historical Data` guard when `< 7` observations exist).
- **Backend API & Adapter Architecture (`server.ts`, `src/server/`)**:
  - Express API server on port `3000` with rate limiting (`180 req/min/IP`), security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`), `/health`, `/ready`, `/metrics` (bearer-token protected when `METRICS_TOKEN` is set), `/sitemap.xml`, and `/robots.txt`.
  - Verified `/api/analyze-url` rejecting SSRF metadata probe `http://169.254.169.254/latest/meta-data` with HTTP `400`.
  - Verified `/api/products`, `/api/products/:slug`, `/api/deals`, `/api/compare`, `/api/recommendations`, `/api/affiliate/click`, `/api/admin/overview`, `/api/admin/refresh`, `/api/admin/retry-job/:jobId`, and `/api/contact`.
  - Modular retailer adapter registry (`AmazonIndiaAdapter`, `FlipkartAdapter`, plus 7 extensible partner slots) operating in explicitly labelled **Demonstration Mode** when live affiliate credentials are unset.
- **Database Persistence & Security (`firestore.rules`, `firebase-blueprint.json`)**:
  - Cloud Firestore schema blueprint and least-privilege security rules validated with `npx eslint firestore.rules` (exit `0`) and unit-tested against admin-role self-escalation, ownership isolation, and `request.time` timestamp validation.
  - Rules deployed to the provisioned Firebase project.
- **Frontend Liquid Glass UI (`src/`)**:
  - Complete responsive navigation, Home, Search & Filters, Product Details (`7d/30d/90d/180d/1y/all` charts + Watchlist + Alert creator + Copy Link), Side-by-Side Comparison (up to 4 variants), Deals Discovery, Categories, Watchlist, Price Alerts, Dashboard, Notifications, Radar AI & Sale Calendar (`/intelligence`), Admin Console, Account Settings, Auth, and legal/transparency pages.
  - Verified in headless Chromium via `playwright-cli` at desktop (`1440x900`, light and dark themes) and mobile (`390x844`) with `0` console errors, `0` console warnings, and `0px` horizontal overflow (`scrollWidth === innerWidth`).

## 3. Automated Test & Build Results
- **Unit & Security Rules Tests (`npm test`)**: `13/13` passed (`src/shared/priceAnalysis.test.ts`, `src/shared/matching.test.ts`, `src/shared/urlSecurity.test.ts`, `src/server/adapters/retailerRegistry.test.ts`, `firestore.rules.test.ts`).
- **TypeScript Type Check (`npm run lint` / `tsc --noEmit`)**: Passed with `0` errors.
- **Production Bundle Build (`npm run build` / `vite build`)**: Passed cleanly.
- **Security Rules Linter (`npx eslint firestore.rules`)**: Exited `0`.

## 4. Issues Identified & Fixed During Audit
1. **Variant Matching Unit Assertion Precision**: Updated `src/shared/matching.test.ts` to test both model-number mismatch across distinct SKUs and storage-capacity mismatch when model numbers match.
2. **Hero Search Placeholder Clipping**: Shortened hero search input placeholder in `src/pages/HomePage.tsx` and added an inline clear button (`X`) and `/` keyboard focus indicator so placeholder text no longer clips on desktop viewports.
3. **One-Click Product Link Sharing**: Added a `Copy Link` button with clipboard feedback and toast confirmation on `ProductDetailPage`.
4. **Intelligence Route Discoverability**: Added `Radar AI & Sale Calendar` (`/intelligence`) links to the mobile drawer and footer `Tracking Tools` section.
5. **Deals Tie-Breaking**: Updated `/api/deals` sorting in `server.ts` to break exact Deal Score ties in favor of `featuredDeal` items while keeping primary Deal Score ordering intact.
6. **Self-Hosted Reference Artifacts**: Added `prisma/schema.prisma` and `scripts/deploy.sh` alongside Docker, Compose, Nginx, Prometheus, Jenkins, GitHub Actions, and browser extension files.

## 5. Implemented & Externally Blocked (Requires External Credentials / Infrastructure)
The following features are architecturally implemented and documented, but live external execution cannot run inside the sandboxed AI Studio runtime without user-supplied credentials or external servers:
- **Live Amazon PA-API 5.0 / Creators API Sync**: Requires `AMAZON_PARTNER_TAG`, `AMAZON_ACCESS_KEY`, and `AMAZON_SECRET_KEY`.
- **Live Flipkart Affiliate API Sync**: Requires `FLIPKART_AFFILIATE_ID` and `FLIPKART_AFFILIATE_TOKEN`.
- **Distributed Redis / BullMQ Workers**: Falls back automatically to the in-process scheduled queue until `REDIS_URL` is provided.
- **PostgreSQL / Docker / Nginx / AWS EC2 / Let's Encrypt SSL**: Provided via `prisma/schema.prisma`, `Dockerfile`, `docker-compose.yml`, `nginx/nginx.conf`, and `scripts/*.sh` for external production hosting.
- **Optional Local LLM (Ollama) Assistant**: Uses statistical price guidance unless `OLLAMA_BASE_URL` points to an active Ollama instance.
