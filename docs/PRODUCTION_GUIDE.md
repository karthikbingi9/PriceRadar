# PriceRadar Architecture, Data Providers, Security & Operations Guide

## 1. System Architecture
- **Frontend SPA**: React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts + Framer Motion (`MotionConfig reducedMotion="user"`).
- **Backend API (`server.ts`)**: Express server serving REST endpoints (`/api/products`, `/api/products/:slug`, `/api/deals`, `/api/analyze-url`, `/api/compare`, `/api/recommendations`, `/api/affiliate/click`, `/api/admin/*`, `/api/contact`), SEO routes (`/sitemap.xml`, `/robots.txt`), and operational probes (`/health`, `/ready`, `/metrics`).
- **Persistence**: Firebase Authentication (Google Sign-In) + Cloud Firestore (`users`, `watchlists`, `alerts`, `notifications`, `searchHistory`, `admins`) protected by `firestore.rules` and validated by `@firebase/eslint-plugin-security-rules`. Docker Compose also provisions PostgreSQL 16 + Redis 7 for self-hosted EC2 deployments.

## 2. Data Provider Integration & Limitations
- **Amazon India Adapter** (`src/server/adapters/retailerRegistry.ts`): Ready for PA-API 5.0 / Creators API once partner tag and keys are supplied.
- **Flipkart Adapter**: Connects to `affiliate-api.flipkart.net/affiliate/1.0/product.json` with `Fk-Affiliate-Id` and `Fk-Affiliate-Token` headers, TTL caching, and bounded exponential backoff.
- **Planned Adapters**: Croma, Reliance Digital, Vijay Sales, Samsung India, Apple Store India, Myntra, and Meesho are pre-registered in the adapter status table and await partner feed credentials.

## 3. Security Controls
- **SSRF Protection**: `src/shared/urlSecurity.ts` enforces HTTPS/HTTP only, strips credentials, blocks loopback/private/link-local metadata IPs (`127.0.0.1`, `169.254.169.254`, `10.0.0.0/8`, `192.168.0.0/16`), and restricts URLs to an explicit retailer host allowlist.
- **Firestore Rules**: Default-deny catch-all, strict `hasAll`/`hasOnly` field checks, regex ID validation, `request.auth.token.email_verified == true` enforcement, and `request.time` timestamp validation.
- **HTTP Hardening & Rate Limiting**: Sliding-window API rate limit (`180 req/min/IP`), `nosniff`, `Referrer-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, and optional Bearer token protection on `/metrics`.

## 4. Infrastructure Cost Profile (AWS EC2)
- **Single-Server Starter (t3.small / Ubuntu 24.04 + Docker Compose)**: ~$15–$22/month for Node/Express, Redis, PostgreSQL, Nginx, and Let's Encrypt SSL.
- **Firebase Spark / Starter Tier**: Free daily quotas (50k Firestore reads, 40k writes/day) suitable for initial launch.

## 5. Disaster Recovery & Backups
- `scripts/backup.sh` creates timestamped gzipped `pg_dump` snapshots.
- `scripts/restore.sh` restores snapshots cleanly into PostgreSQL.
- Target RTO: < 15 minutes; RPO: 24 hours (daily cron) or 1 hour (hourly cron).
