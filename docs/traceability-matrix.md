# Ma trận truy vết BrewLite (TV1 Nguyễn Minh Triết – Requirements Owner)

Ma trận này là trách nhiệm của **TV1 Nguyễn Minh Triết (Requirements Owner)**. Phạm vi task TV1 gồm: thu thập stakeholder/phạm vi và giả định tại `docs/requirements/context-and-scope.md`; quản lý FR/NFR, MoSCoW và Acceptance Criteria trong `docs/requirements/srs.md`; đặc tả UC-05 tại `docs/requirements/uc-checkout-spec.md`; duy trì use-case diagram và ma trận truy vết này.

## Trạng thái triển khai

| Mã yêu cầu | Use-case / User Story | Thiết kế / Sơ đồ | Code / API | Test | Kết quả |
|:--|:--|:--|:--|:--|:--|
| FR-01 | UC-01 – Xem menu | Use-case, Activity, Product trong Class | `GET /products` (`order: { id: 'ASC' }`); `apps/web/src/app/storefront.tsx` (tìm không dấu, lọc nhóm, sắp xếp giá) | `products.controller.spec.ts`; `products.service.spec.ts`; `checkout.spec.ts` | Pass. API unit + HTTP E2E + browser E2E pass. |
| FR-02 | UC-02 – Chi tiết, size/topping | Product, OrderItem trong Class; UC-05 | `GET /products/:id`, `GET /pricing/options`; `ProductDialog` tùy chỉnh size/topping, giá ước tính | `products.controller.spec.ts`; `pricing.service.spec.ts`; `checkout.spec.ts` | Pass. API tests và browser E2E pass. |
| FR-03 | UC-03 – Quản lý giỏ hàng | Activity; UC-05 | Cart state + `localStorage` (kèm fallback in-memory & `adoptGuestCart`) trong `apps/web/src/app/page.tsx` | `checkout.spec.ts` (kèm test chặn storage & giới hạn tồn kho) | Pass. |
| FR-04 | UC-04 – Đăng ký/đăng nhập/RBAC | Use-case, Activity, Sequence, User/UserRole trong Class; ADR-002 | `POST /auth/register`, `/auth/login`, `GET /auth/me`; `JwtStrategy` (`isActive` + `sessionVersion`); `RolesGuard`; `sessionStorage` | `auth/*.spec.ts`, `roles.guard.spec.ts`, `app.e2e-spec.ts`, `checkout.spec.ts`, `operations.spec.ts` | Pass. Thu hồi token tức thì khi khóa/đổi mật khẩu và chặn 403 theo vai trò đã kiểm chứng trong E2E. |
| FR-05 | UC-05 – Tạo & hủy đơn chưa thanh toán | Activity, Sequence, Order/OrderItem/InventoryReservation trong Class | `POST /orders` (JWT, server-side pricing, DB transaction, `Idempotency-Key`), `DELETE /orders/:id` | `orders.service.spec.ts`, `orders.integration.spec.ts`, `app.e2e-spec.ts`, `checkout.spec.ts` | Pass. |
| FR-06 | UC-05 – Thanh toán | Sequence, Payment/PaymentAttempt trong Class; ADR-004 | `POST /payments`, `GET /payments/:id`; payment idempotency key; mock gateway; retry/reconcile UI | `payments/*.spec.ts`, `payments.integration.spec.ts`, `app.e2e-spec.ts`, `checkout.spec.ts` | Pass. |
| FR-07 | UC-06 – Xác nhận/lịch sử | Order trong Class; UC-05 | `GET /orders/:id`, `GET /orders/me`; `Receipt` chi tiết món & `CustomerOrders` tự động poll đơn đang xử lý | `orders.controller.spec.ts`, `app.e2e-spec.ts`, `checkout.spec.ts` | Pass. |
| FR-08 | UC-05, UC-07 – State machine đơn hàng | OrderStatus trong Class | Đầy đủ 7 trạng thái `PENDING`, `PAID`, `PREPARING`, `READY`, `COMPLETED`, `PAYMENT_FAILED`, `CANCELLED`; `FulfillmentService` kiểm tra bước kế tiếp | `fulfillment.service.spec.ts`, `app.e2e-spec.ts`, `operations.spec.ts` | Pass. Chuyển nhảy cóc bị chặn với `409 INVALID_ORDER_TRANSITION`. |
| FR-09 | UC-05 – Kiểm soát tồn kho | Activity, Sequence, Order/InventoryReservation trong Class; ADR-003 | `OrdersService` & `CatalogAdminService` dùng `pessimistic_write`; `InventoryService` consume/release/reacquire/expire | `orders.integration.spec.ts`, `payments.integration.spec.ts`, `catalog-admin.service.spec.ts` | Pass. |
| FR-10 | UC-08 – Promotion/Loyalty (Could) | Promotion/LoyaltyTransaction trong Class (mô hình mục tiêu) | Chưa có module/API/entity | Chưa có | Ngoài MVP (`Could`). |
| FR-11 | UC-07 – Barista cập nhật trạng thái tại quầy | Use-case, OrderStatus trong Class | `GET /staff/orders`, `PATCH /staff/orders/:id/status`; UI `/staff` kèm thời gian chờ & xác nhận giao đơn | `fulfillment.service.spec.ts`, `app.e2e-spec.ts`, `operations.spec.ts` | Pass. |
| FR-12 | UC-09 – Quản trị tài khoản, tổng quan & thực đơn | Use-case, UserRole/Product trong Class | `GET /admin/overview`, `/admin/users`, `/admin/products`; UI `/admin`, `/admin/menu`, `bootstrap-admin.ts` | `accounts.service.spec.ts`, `catalog-admin.service.spec.ts`, `app.e2e-spec.ts`, `operations.spec.ts` | Pass. |
| NFR-01 | Hiệu năng | SRS; deployment diagram | `GET /products`; font `Be Vietnam Pro`, `Fraunces`, `JetBrains Mono` tự host | Local API smoke & Next.js production build | Đã tối ưu self-hosted font; chưa có benchmark tải lớn trên production. |
| NFR-02 | Bảo mật | ADR-002, Sequence, Deployment | `bcrypt`, JWT (`sessionVersion`), `RolesGuard`, `ValidationPipe`, security headers ở NestJS + CSP/headers ở Next.js | Auth/RBAC/Accounts unit + API E2E; Next.js build + Playwright E2E | Pass local; production secrets nằm ngoài Git. |
| NFR-03 | Mobile-first/PWA | Architecture overview, Deployment | Next.js mobile-first UI, manifest/SVG icons đồng bộ, `apps/web/public/sw.js` (`brewlite-shell-v5`) cache shell/fonts/catalog | Web lint/build; `checkout.spec.ts` (320px + offline); `operations.spec.ts` (390px) | Pass local; installability trên thiết bị thật chưa kiểm thử. |
| NFR-04 | Docker, CI/CD | Deployment diagram, ADR-006, `docs/deployment.md` | `docker-compose.yml`, `docker-compose.test.yml`, `.github/workflows/ci.yml` & `cd.yml` (đồng bộ `postgres:15-alpine`) | Local build & E2E verification | Pass local; production CD cho nhánh mới chờ merge. |
| NFR-05 | Health/quan sát | Deployment diagram | `GET /health` kiểm tra DB; `HttpExceptionFilter` chuẩn hóa payload lỗi | `health.controller.spec.ts`, `app.e2e-spec.ts` | Pass. |
| NFR-06 | Migration/seed | Class, ADR-003, Deployment | TypeORM migrations (`1760..` → `1764..`), `seed.ts` (9 món + `SEED_DEMO_ACCOUNTS` opt-in), `bootstrap-admin.ts` | `1762..spec.ts`, `1763..spec.ts`, `1764..spec.ts`, `demo-products.seed.spec.ts`, `seed:prod` trên PG 15 | Pass. |
| NFR-07 | Testability | SRS, UC-05; `tests/README.md` | API unit/integration/Nest HTTP E2E; Playwright browser E2E (`checkout.spec.ts`, `operations.spec.ts`) | API unit 31 suites/135 pass (2 integration suites/9 tests skipped khi không có DB); PG integration 2 suites/9 pass; API E2E 1 suite/2 pass; Browser E2E 8/8 pass | Pass. |

## Test evidence đã kiểm chứng trên nhánh hiện tại

- API lint (`oxlint --type-aware`): **PASS** (102 files, 0 warnings, 0 errors).
- API unit tests (không có `TEST_DATABASE_URL`, Node v22.23.5 + `jest-cjs-transformer.cjs`): **31 suites passed (135 tests passed), 2 integration suites skipped (9 tests skipped)**.
- API PostgreSQL 15.20 integration (`npm run test:integration`): **2 suites, 9 tests PASS**.
- API HTTP E2E (`npm run test:e2e`): **1 suite, 2 tests PASS** (gồm customer checkout, order cancel, RBAC, staff fulfillment, admin accounts/overview/products, session revocation).
- API production build (`npm run build`) & idempotent seed (`SEED_DEMO_ACCOUNTS=true npm run seed:prod`): **PASS** (9 products, 3 demo accounts).
- Web lint (`eslint`) & Next.js 16.4 production build (`npm run build`): **PASS** (`/`, `/admin`, `/admin/menu`, `/staff`, `/manifest.webmanifest`).
- Playwright browser E2E (`npm run test:e2e`): **8/8 PASS** (6 tests trong `checkout.spec.ts` + 2 tests trong `operations.spec.ts`).
- PlantUML SVGs: đã xuất lại toàn bộ 5 file `.svg` trong `docs/diagrams/` từ nguồn `.puml`.
