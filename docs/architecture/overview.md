# Kiến trúc BrewLite

Tài liệu mô tả kiến trúc BrewLite theo SRS và các sơ đồ UML. Repository gồm Next.js tại `apps/web`, NestJS tại `apps/api`, PostgreSQL, TypeORM migrations và CI/CD GitHub Actions. Production target là Vercel (web), Render Web Service (API) và Render PostgreSQL managed; Docker Compose chỉ dùng local/testing. Xem [deployment runbook](../deployment.md).

## 1. Mục tiêu và phạm vi

Hỗ trợ đầy đủ luồng **Khách hàng** (UC-01..UC-06: xem menu → chọn size/topping → giỏ hàng → đăng nhập → tạo đơn / hủy đơn chưa thanh toán → thanh toán Ví/Thẻ mô phỏng → hóa đơn & lịch sử tự cập nhật), **Nhân viên quầy** (UC-07 tại `/staff`: tiếp nhận và chuyển trạng thái `PAID → PREPARING → READY → COMPLETED`), và **Quản trị viên** (UC-09 tại `/admin` và `/admin/menu`: tổng quan KPI, quản lý tài khoản, quản lý thực đơn và nhập tồn kho). Công nghệ ràng buộc: Next.js, NestJS, PostgreSQL và Docker. Tham chiếu [SRS](../requirements/srs.md), [phạm vi](../requirements/context-and-scope.md) và [UC-05](../requirements/uc-checkout-spec.md).

Khuyến mãi và loyalty (FR-10) thuộc phạm vi mở rộng `Could` và chưa triển khai.

## 2. Cách tiếp cận kiến trúc

Backend là modular monolith theo lớp. Một NestJS API chứa các module nghiệp vụ, dùng chung PostgreSQL; frontend Next.js build độc lập (`standalone`). Cách này giữ transaction đơn hàng, tồn kho và điều phối quầy trong cùng một hệ thống nhất quán, đồng thời giảm độ phức tạp vận hành.

## 3. Thành phần và trách nhiệm

| Thành phần | Trách nhiệm | Ranh giới |
|---|---|---|
| Trình duyệt khách hàng & vận hành | Hiển thị menu, giỏ, auth, checkout, xác nhận, lịch sử, `/staff`, `/admin`, `/admin/menu` | Dữ liệu UI không quyết định giá cuối, quyền hạn hay kết quả thanh toán |
| `apps/web` — Next.js / Vercel | Mobile-first/PWA UI; font tự host; cart lưu `localStorage`, JWT/draft lưu `sessionStorage`; gọi Nest API | Manifest/icons, Service Worker cache shell/fonts/static/public catalog và Playwright E2E |
| `apps/api` — NestJS / Render | Xác thực JWT (`sessionVersion`), phân quyền `RolesGuard`, validation, giá, đơn, tồn kho, payment, `/staff/orders`, `/admin/*` | Quyết định nghiệp vụ, lock transaction và kiểm tra quyền truy cập; `/health` kiểm tra DB |
| PostgreSQL / Render | Lưu dữ liệu domain, enum, ràng buộc, transaction, advisory lock | Render managed database; API kết nối nội bộ, browser không kết nối trực tiếp |
| Payment mock trong API | Giả lập success/fail/timeout qua interface `PaymentGateway` | Lifeline Payment trong UML mô tả ranh giới mock tách khỏi DB transaction |

## 4. Phân lớp backend

Luồng phụ thuộc: `Controller / DTO / JwtAuthGuard / RolesGuard → Service → TypeORM DataSource / Transaction → PostgreSQL`.

Các module hiện có:
- `ProductsModule` (`GET /products`, `GET /products/:id` — public read-only theo thứ tự `id ASC`)
- `PricingModule` (`GET /pricing/options`)
- `AuthModule` & `UsersModule` (`POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PATCH /auth/me`, `PATCH /auth/me/password`, `JwtStrategy` kiểm tra `isActive` + `sessionVersion`, `RolesGuard`)
- `OrdersModule` (`POST /orders`, `GET /orders/me`, `GET /orders/:id`, `DELETE /orders/:id`)
- `InventoryModule` (`InventoryService`, `InventoryExpiryScheduler` giải phóng đơn hết hạn 15 phút)
- `PaymentsModule` (`POST /payments`, `GET /payments/:id`, `MockPaymentGateway`)
- `OperationsModule`:
  - `AccountsService` (`/admin/users`: tìm kiếm, lọc, tạo, sửa tài khoản dưới `pg_advisory_xact_lock`, chặn admin tự khóa/hạ quyền)
  - `FulfillmentService` (`/staff/orders`: snapshot `REPEATABLE READ` + bộ đếm trạng thái, chuyển trạng thái tuần tự có `pessimistic_write`)
  - `CatalogAdminService` (`/admin/overview`, `/admin/products`: tổng hợp doanh thu/hàng đợi/tồn kho `REPEATABLE READ`, thêm/sửa món và nhập kho dưới `pessimistic_write`)
- `HealthController` (`GET /health`)

## 5. Luồng checkout và tính nhất quán

1. UI gửi giỏ hàng và JWT tới `POST /orders` kèm `Idempotency-Key`.
2. API xác minh token (`isActive` + `sessionVersion`), validate DTO, tính giá phía server.
3. Trong transaction `READ COMMITTED`, API lấy `pg_advisory_xact_lock(hashtext(userId), hashtext(key))`, khóa `Product` theo thứ tự `id ASC` (`pessimistic_write`), kiểm tra và trừ tồn kho, tạo `Order (PENDING)`, `OrderItems` và `InventoryReservation (HELD, TTL 15 phút)`.
4. UI gửi `POST /payments` với `Idempotency-Key` riêng. Tx 1 xác minh quyền sở hữu, tạo `PaymentAttempt (PROCESSING)` và chuyển reservation sang `PAYMENT_PENDING`.
5. Payment mock xử lý ngoài DB transaction.
6. Tx 2 ghi kết quả: `SUCCESS` → `Order: PAID`, `Reservation: CONSUMED`; `FAILED` xác nhận → `Order: PAYMENT_FAILED`, `Reservation: RELEASED`, hoàn kho; `UNKNOWN`/timeout → giữ `PAYMENT_PENDING` và reconcile bằng chính `Idempotency-Key` cũ.
7. Sau khi `PAID`, nhân viên quầy (`/staff`) xử lý đơn qua chuỗi `PAID → PREPARING → READY → COMPLETED` với lock hàng đơn hàng.

## 6. Bảo mật và phi chức năng

- **FR-04 / NFR-02:** `bcrypt` (cost 12), JWT `HS256` kèm thu hồi tức thì qua `sessionVersion` và `isActive`, `RolesGuard` cho `/staff/*` và `/admin/*`, HTTP security headers ở cả NestJS (`x-powered-by` disabled, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) và Next.js (`CSP`, `X-Frame-Options`, `Permissions-Policy`, `Referrer-Policy`). Web giữ JWT trong `sessionStorage` theo tab.
- **FR-09:** `pessimistic_write` lock sản phẩm theo thứ tự ổn định tránh deadlock và ngăn bán vượt tồn kho cả khi khách đặt hàng đồng thời lẫn khi admin cập nhật kho.
- **NFR-03:** Giao diện mobile-first (đã kiểm thử không tràn ngang từ 320px đến desktop), font `Be Vietnam Pro`, `Fraunces`, `JetBrains Mono` tự host đầy đủ dấu tiếng Việt, Service Worker `brewlite-shell-v5` cache shell/font/catalog offline.
- **NFR-07:** Kiểm thử tự động gồm Jest unit tests, PostgreSQL integration tests, Nest HTTP E2E tests và Playwright browser E2E (cho cả luồng khách hàng lẫn nhân viên/quản trị).

## 7. Truy vết thiết kế

| Yêu cầu | Tài liệu thiết kế | Vị trí mã nguồn |
|---|---|---|
| FR-01–03, NFR-03 | Storefront & PWA | `apps/web/src/app/page.tsx`, `apps/web/src/components/storefront/`, `apps/web/public/sw.js`, `ProductsModule`, `PricingModule` |
| FR-04, NFR-02 | ADR-002 | `apps/api/src/auth/`, `apps/api/src/users/`, `apps/web/src/components/account/`, `apps/web/next.config.ts` |
| FR-05, FR-09, NFR-06 | ADR-003 | `apps/api/src/orders/`, `apps/api/src/inventory/`, `apps/api/src/database/migrations/` |
| FR-06 | ADR-004 | `apps/api/src/payments/`, `apps/web/src/components/storefront/checkout-panel.tsx` |
| FR-07, FR-08, FR-11, FR-12 | Use-case, Class, OperationsModule | `apps/api/src/operations/`, `apps/web/src/components/operations/`, `apps/web/src/app/staff/`, `apps/web/src/app/admin/` |
| NFR-04–05 | ADR-006, deployment.md | `.github/workflows/`, `docker-compose.prod.yml`, `Caddyfile`, `apps/api/src/health.controller.ts` |
