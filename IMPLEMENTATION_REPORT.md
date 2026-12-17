# PriceRadar — Comprehensive Amazon India & Flipkart Integration Report

## 1. Summary of Architecture & Upgrades Implemented

PriceRadar has been upgraded into a multi-category, scalable cross-platform price comparison and tracking platform supporting **Amazon India (`amazon.in`)** and **Flipkart (`flipkart.com`)** across Indian retail verticals.

### Key Modules Implemented
1. **Multi-Category Taxonomy & Dynamic Discovery (`src/shared/categories.ts`, `src/shared/types.ts`)**
   - Supports 16+ canonical retail verticals (Smartphones & Tablets, Computers & Laptops, Audio & Appliances, Fashion & Footwear, Furniture & Home Decoration, Kitchen & Household, Beauty & Personal Care, Groceries & Pantry, Books & Stationery, Gaming & Entertainment, Sports & Fitness, Automotive & Mobility, Toys & Baby Care, Jewellery & Watches, Industrial & Office Supplies, Musical Instruments/Pet/Specialty) plus automatic dynamic category registration when new feeds introduce unmapped categories.
   - Complete product metadata schema: GTIN/EAN/UPC, ASIN, FSN, subcategory, delivery charge (`deliveryChargeInPaise`), total landed cost (`bestTotalCostInPaise`), ₹ price difference & % savings vs next-cheapest retailer, official product URL vs affiliate URL, warranty info, and 24-hour data freshness classification (`current`, `stale`, `unavailable`).

2. **Cross-Platform Matching Engine (`src/shared/matchingEngine.ts`)**
   - Computes deterministic match confidence (`0–100`) using GTIN/EAN/UPC identifiers (`96`), Brand + Model Number (`90`), normalized title Jaccard similarity, and matching hardware specifications.
   - Strictly rejects merges (`<60`) on storage, RAM, pack quantity, size, colorway, brand, or model number conflicts.
   - Routes borderline candidates (`60–84`) to `PendingMatchReview` in `/admin` (`Approve Merge` / `Reject`).

3. **Authorized Retailer Adapters (`src/server/adapters/retailerRegistry.ts`)**
   - **Amazon India Adapter**: Implements AWS Signature Version 4 (`buildAmazonPaApiSignedHeaders`) for PA-API 5.0 `GetItems` and `SearchItems`, affiliate tag attachment, TTL caching, exponential backoff, and daily quota accounting (`requestsUsedToday / 8640`).
   - **Flipkart Affiliate Adapter**: Implements product lookup, keyword search, and category directory feed discovery (`discoverCategoryFeeds`) using `Fk-Affiliate-Id` and `Fk-Affiliate-Token` headers (`requestsUsedToday / 50000`).
   - **Transparency & Anti-Fabrication Policy**: Runs in clearly labelled **Demonstration Mode** when live API keys are unset (`NODE_ENV=production` + `ENABLE_DEMO_CATALOG=false` disables seed demonstration records). Never bypasses CAPTCHAs or scrapes HTML behind anti-bot protections.

4. **Persistent Catalog Index, Search, & Worker (`src/server/services/catalogStore.ts`, `src/server/services/priceWorker.ts`, `server.ts`)**
   - Inverted full-text token index persisted to `.priceradar-data/catalog-index.json`, with incremental sync checkpoints in `.priceradar-data/sync-state.json`.
   - New & upgraded endpoints: `GET /api/categories`, `GET /api/products/suggest`, `GET /api/products` (pagination, natural-language price/category parsing, `didYouMean`, dynamic brand/category facets), `POST /api/discover`, `POST /api/analyze-url` (SSRF-hardened), `POST /api/admin/schedule`, `POST /api/admin/match-review/:reviewId`, and `POST /api/admin/import-feed`.

5. **Upgraded Frontend Experiences**
   - `HomePage` & `SearchResultsPage`: Live `/api/products/suggest` autocomplete, natural-language query badge (`"laptop under 95000"`), typo suggestions, dynamic brand/category facets, price range filters, pagination, and on-demand catalog discovery trigger.
   - `CategoriesPage`: Live `/api/categories` metrics and dynamically discovered category badges.
   - `ProductDetailPage` & `ComparePage`: Total landed cost (base + delivery charge), ₹ difference & % savings, 24h freshness indicator, GTIN/EAN & warranty metadata, official listing links, and dynamic catalog loading.
   - `AdminDashboardPage`: Marketplace KPI cards, daily adapter quota tracking, Cross-Platform Match Review Queue, Sync Schedule editor, Authorized JSON Feed Ingestion form, and Recently Updated feed.

---

## 2. Measured Verification Results (Actual Observed Outputs)

### Build, Typecheck & Automated Tests
- **TypeScript (`npm run lint` / `tsc --noEmit`)**: Passed (`0` errors).
- **Production Bundle (`vite build`)**: Succeeded cleanly.
- **Automated Test Suite (`npm test`)**: **`22 / 22` tests passing** (`100%` pass rate across `firestore.rules.test.ts`, `src/server/adapters/retailerRegistry.test.ts`, `src/shared/matching.test.ts`, `src/shared/matchingEngine.test.ts`, `src/shared/priceAnalysis.test.ts`, and `src/shared/urlSecurity.test.ts`).

### Live API & Catalog Measurements (`GET /api/admin/overview`, `GET /api/categories`)
- **Total Indexed Products**: `22` products (`23` variants)
- **Marketplace Coverage**: `22` Amazon India listings · `21` Flipkart listings · `21` matched cross-platform products · `1` single-retailer product · `1` pending match review (`rev-pending-01`, 74% confidence)
- **Category & Brand Breadth**: `20` registered categories (`19` populated verticals) across `18` brands
- **Data Freshness**: `42` current (`<=24h`) · `2` stale (`>24h`) · `1` unavailable/out-of-stock offer
- **Storage & Index Footprint**: `509 KB` persisted index (`.priceradar-data/catalog-index.json`), `341` inverted search tokens
- **API Functional & Security Checks**:
  - `GET /api/products?q=laptop+under+95000` parsed `maxPriceRupees: 95000`, `category: "laptops"`, returning `Apple MacBook Air 13" M3`.
  - `GET /api/products/suggest?q=ps5` returned `Sony PlayStation 5 Slim Disc Console (1TB)`.
  - `POST /api/analyze-url` with `http://169.254.169.254/latest/meta-data` returned `HTTP 400` (SSRF blocked).

### Browser Verification (`playwright-cli`, Chromium)
- Desktop (`1440×900`) verified across `/categories`, `/product/green-soul-zodiac-pro-ergonomic-chair` (total landed cost + ₹199 delivery breakdown + EAN + warranty), `/search?q=laptop+under+95000`, and `/admin`.
- Mobile (`390×844`) verified on `/categories` with `scrollWidth: 390 === innerWidth: 390` (`0px` horizontal overflow).
- Browser console errors across all visited views: `0`.

---

## 3. Honest Limitations, Live API Requirements & Cost Estimate

- **Live API Activation Requirements**: Because `AMAZON_PARTNER_TAG`, `AMAZON_ACCESS_KEY`, `AMAZON_SECRET_KEY`, `FLIPKART_AFFILIATE_ID`, and `FLIPKART_AFFILIATE_TOKEN` are unset in this preview environment, adapters operate in **Demonstration Mode** and `POST /api/discover` reports that authorized credentials are required before querying live external Amazon/Flipkart endpoints.
- **Scale & Infrastructure Notes**: File-backed index persistence (`.priceradar-data/catalog-index.json`) and in-process scheduling run cleanly for small-to-medium catalogs with zero external dependencies. For high-volume multi-million SKU ingestion, configure `REDIS_URL` (BullMQ distributed queues) and `DATABASE_URL` (PostgreSQL with `prisma/schema.prisma`) as documented in `docs/MARKETPLACE_INTEGRATION.md`.
- **Estimated Monthly Operating Cost**:
  - **AI Studio / Local Preview / Free Tiers**: `₹0/month` (Firebase Spark tier + local catalog storage + official affiliate APIs carry no direct API subscription fee).
  - **Self-Hosted Production (Optional AWS VPS)**: `~₹1,850/month` for an AWS `t3.small` instance + managed PostgreSQL/Redis with Let's Encrypt SSL.
