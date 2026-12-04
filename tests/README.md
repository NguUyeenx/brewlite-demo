# BrewLite test index

Automated tests cover the NestJS API and the Next.js browser flows:

- Unit tests: `apps/api/src/**/*.spec.ts` (31 unit suites; `jest-cjs-transformer.cjs` ensures Node 22 LTS and Node 24+ compatibility with NestJS 12 ESM packages)
- PostgreSQL integration tests: `apps/api/src/**/*.integration.spec.ts` (2 suites, 9 tests)
- HTTP E2E tests (Nest + Supertest): `apps/api/test/*.e2e-spec.ts` (covers health, catalog, customer checkout/cancellation, RBAC, staff fulfillment, admin overview/accounts/products)
- Browser E2E tests (Playwright): `apps/web/e2e/checkout.spec.ts` (6 tests) and `apps/web/e2e/operations.spec.ts` (2 tests)
- Run instructions and local Compose setup: [root README](../README.md)

The browser suite runs the web production build against an isolated API test double (`apps/web/e2e/mock-api-server.mjs`). It exercises menu customization, cart, registration, order/payment, payment reconciliation, order history, staff counter workflow, admin overview/accounts/catalog management, manifest delivery, and cached catalog access while offline. Install Chromium once with `npx playwright install chromium`, then run `npm run test:e2e` from `apps/web` after building with `NEXT_PUBLIC_API_URL=http://127.0.0.1:4174`.
