# PriceRadar — Marketplace Integration, Compliance & Operations Guide

## 1. Authorized Data Acquisition Architecture

PriceRadar integrates exclusively through official, authorized retailer APIs and approved product feeds:

1. **Amazon India (`amazon.in`) — PA-API 5.0 / Creators API**
   - Uses AWS Signature Version 4 (`buildAmazonPaApiSignedHeaders` in `src/server/adapters/retailerRegistry.ts`) against `https://webservices.amazon.in/paapi5/getitems` and `/paapi5/searchitems`.
   - Required environment variables:
     - `AMAZON_PARTNER_TAG` (Amazon Associates India tracking ID)
     - `AMAZON_ACCESS_KEY`
     - `AMAZON_SECRET_KEY`
     - `AMAZON_PAAPI_HOST` (default `webservices.amazon.in`)
     - `AMAZON_PAAPI_REGION` (default `eu-west-1`)
   - Compliance notes: PA-API enforces strict request-per-second (TPS) and daily quota ceilings (`8,640/day` baseline, scaling with shipped revenue) and requires displaying live/recently cached pricing with Amazon Associates attribution links.

2. **Flipkart (`flipkart.com`) — Affiliate Product Feeds & Offers API**
   - Uses `Fk-Affiliate-Id` and `Fk-Affiliate-Token` headers against `https://affiliate-api.flipkart.net/affiliate/1.0/product.json`, `/search.json`, and the Category Directory Feed (`/affiliate/api/{id}.json`).
   - Required environment variables:
     - `FLIPKART_AFFILIATE_ID`
     - `FLIPKART_AFFILIATE_TOKEN`
   - Automatically discovers newly listed category feeds via `FlipkartAdapter.discoverCategoryFeeds()`.

3. **Authorized JSON Feed Ingestion**
   - Authenticated operators can ingest verified partner feed batches via `POST /api/admin/import-feed` (or from `/admin`). Every record passes Zod validation, domain allowlist validation (`validateAndParseProductUrl`), category normalization, and cross-platform matching.

4. **Demonstration Mode & Anti-Fabrication Policy**
   - When Amazon/Flipkart API credentials are absent, adapters automatically run in **Demonstration Mode** with visible labeling in UI and API responses (`sourceMode: "demonstration"`).
   - Setting `NODE_ENV=production` and `ENABLE_DEMO_CATALOG=false` disables demonstration seed data automatically.
   - PriceRadar **never** scrapes HTML behind CAPTCHAs, **never** bypasses anti-bot protections, and **never** fabricates historical price points (`null` observations remain visible gaps).

## 2. Cross-Platform Matching & Variant Isolation

`src/shared/matchingEngine.ts` computes confidence scores (`0–100`):
- **Hard Conflict Rejection (`<60`)**: Storage (`128GB` vs `256GB`), RAM (`8GB` vs `16GB`), pack quantity (`Pack of 2` vs `Pack of 4`), size (`UK 9` vs `UK 10`), colorway, brand, or model number mismatches are rejected immediately so incompatible products are never merged.
- **Auto-Merge (`>=85`)**: Exact GTIN/EAN/UPC match (`96`), exact Brand + Model Number (`90`), or high normalized title + multi-spec match merges listings into a single unified SKU.
- **Manual Review Queue (`60–84`)**: Borderline cross-platform candidates appear in `/admin` (`Cross-Platform Match Review Queue`) with Approve / Reject controls.

## 3. Background Worker, Freshness SLA & Resilience

- `src/server/services/priceWorker.ts` runs prioritized refresh batches (`searchCount` descending) with incremental checkpoints persisted to `.priceradar-data/sync-state.json`.
- Sync interval is configurable at runtime via `POST /api/admin/schedule` (`5` to `1440` minutes) or `SYNC_INTERVAL_MS`.
- Listings older than **24 hours** are automatically flagged as **Stale (>24h)** across APIs and product pages; out-of-stock or null offers are marked **Unavailable**.
- When `REDIS_URL` is provided in self-hosted environments, the coordinator reports Redis/BullMQ readiness; `CATALOG_INDEX_PATH` defaults to `.priceradar-data/catalog-index.json`.

## 4. Infrastructure & Ubuntu Deployment

- **Development / Preview (Port 3000)**:
  ```bash
  npm install
  npm run dev
  ```
- **Production Build & Start**:
  ```bash
  npm run build
  npm start
  ```
- **Ubuntu Automated Setup**:
  Review `scripts/install-ubuntu.sh` and `scripts/deploy.sh` along with `docker-compose.yml` and `nginx/` before provisioning on a fresh Ubuntu 22.04/24.04 VPS.
  - Set `ADMIN_API_KEY` in `.env` in production to enforce Bearer-token protection on `/api/admin/*` POST endpoints.
