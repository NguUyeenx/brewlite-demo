# BrewLite release notes

## Role-based Operations & Craft Overhaul (`feature/role-based-demo`)

### Included

- **Role-based Access Control & Immediate Session Revocation:** Added `UserRole` (`CUSTOMER`, `STAFF`, `ADMIN`), `isActive`, `sessionVersion`, `RolesGuard`, and `accounts:bootstrap` CLI (`apps/api/src/bootstrap-admin.ts`). Locking an account or resetting a password increments `sessionVersion` and revokes existing JWTs immediately.
- **Staff Counter Queue (`/staff` & `/staff/orders`):** Implemented `FulfillmentService` using `REPEATABLE READ` snapshots and `pessimistic_write` row locks to enforce `PAID → PREPARING → READY → COMPLETED`, paired with a mobile-ready queue UI with live polling, wait-time badges, search, and delivery confirmation.
- **Admin Operations Suite (`/admin` & `/admin/menu`):** Added `GET /admin/overview`, `/admin/users`, and `/admin/products` (`GET`, `POST`, `PATCH`) under advisory/row locks, plus UI for operational KPIs, account management, and real-time menu/stock editing (`+10 kho` quick restock).
- **Customer Experience & Security Hardening:**
  - Deterministic menu sorting (`order: { id: 'ASC' }`) and storefront price sorting.
  - Itemized receipt view and automatic order-history polling while orders are active (`PENDING`/`PAID`/`PREPARING`/`READY`), plus unpaid order cancellation (`DELETE /orders/:id`).
  - Self-hosted Vietnamese fonts (`Be Vietnam Pro`, `Fraunces`, `JetBrains Mono`), unified flat SVG brand icons, Service Worker `brewlite-shell-v5`, and strict HTTP security headers/CSP in both NestJS and Next.js.
  - Opt-in local demo account seeding via `SEED_DEMO_ACCOUNTS=true` (`admin@brew.vn`, `staff@brew.vn`, `user@brew.vn`, password `12345678`).
- **Tooling & Test Reliability:** Added `jest-cjs-transformer.cjs` so Jest 30 runs NestJS 12 ESM packages cleanly on Node 22 LTS as well as Node 24+; aligned CI/CD PostgreSQL image to `postgres:15-alpine`.

### Verification recorded

- **API lint (`oxlint --type-aware`):** **PASS** (102 files, 0 warnings, 0 errors).
- **API unit tests (no `TEST_DATABASE_URL`, Node v22.23.5):** **31/31 unit suites PASS (135 tests passed; 2 DB integration suites / 9 tests skipped)**.
- **PostgreSQL 15.20 integration tests (`npm run test:integration`):** **2/2 suites, 9/9 PASS**.
- **API HTTP E2E (`npm run test:e2e`):** **1/1 suite, 2/2 PASS**.
- **API build & idempotent seed (`SEED_DEMO_ACCOUNTS=true npm run seed:prod`):** **PASS** (9 products + 3 local demo accounts).
- **Web lint (`eslint`) & Next.js build (`npm run build`):** **PASS**.
- **Playwright browser E2E (`npm run test:e2e`):** **8/8 PASS** (`checkout.spec.ts` + `operations.spec.ts`).
- **PlantUML diagrams:** All 5 `.svg` previews regenerated from updated `.puml` sources.
