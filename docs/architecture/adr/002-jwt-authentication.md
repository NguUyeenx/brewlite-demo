# ADR 002 Xác thực JWT, mật khẩu băm và phân quyền RBAC

Trạng thái: Đã chấp nhận và hiện thực đầy đủ ở cả API và Web.

## Bối cảnh và lựa chọn

FR-04 yêu cầu đăng ký, đăng nhập, cấp JWT, bảo vệ route đặt đơn và phân quyền 3 vai trò (`CUSTOMER`, `STAFF`, `ADMIN`); NFR-02 yêu cầu bảo vệ dữ liệu và thu hồi phiên khi tài khoản bị khóa hoặc đổi mật khẩu.

## Quyết định

1. **Mật khẩu & Tài khoản:** API băm mật khẩu bằng `bcrypt` (cost 12, giới hạn 72 UTF-8 bytes kiểm tra ở cả DTO và UI), không bao giờ trả `passwordHash`. Khi đăng nhập bằng email không tồn tại, service vẫn chạy `bcrypt.hash` giả để giảm chênh lệch thời gian dò tài khoản.
2. **JWT & Thu hồi phiên tức thì (`sessionVersion`):** Token ký `HS256` chứa `sub` (UUID) và `sessionVersion`. Mỗi request qua `JwtAuthGuard` và `JwtStrategy` đều đối chiếu DB: nếu `isActive === false` hoặc `sessionVersion` khác token, API trả ngay `401 INVALID_ACCESS_TOKEN`. Khi admin khóa tài khoản hoặc đặt lại mật khẩu, `sessionVersion` tự động tăng trong transaction.
3. **Phân quyền (`RolesGuard`):**
   - `POST /auth/register` luôn tạo vai trò `CUSTOMER` (bỏ qua mọi cố gắng gửi `role` từ client qua `ValidationPipe` whitelist).
   - `GET /staff/orders`, `PATCH /staff/orders/:id/status`: yêu cầu `STAFF` hoặc `ADMIN`.
   - `/admin/overview`, `/admin/users`, `/admin/products`: chỉ cho phép `ADMIN`; admin không thể tự khóa hoặc tự hạ quyền chính mình.
4. **Lưu trữ token & Security Headers:** Web lưu access token trong `sessionStorage` (cách ly theo tab) và gửi qua header `Authorization: Bearer <token>`. Cả Next.js (`next.config.ts`) và NestJS (`main.ts`) đều bật `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` và `Referrer-Policy` để giảm thiểu rủi ro XSS/clickjacking.

## Hệ quả và kiểm chứng

- Việc đối chiếu DB trên mỗi request được bảo vệ đánh đổi một query nhẹ theo khóa chính `users.id` để đổi lấy khả năng thu hồi phiên ngay lập tức khi khóa nhân viên/đổi mật khẩu — phù hợp quy mô BrewLite.
- Kiểm thử: unit tests (`auth.service.spec.ts`, `jwt-auth.guard.spec.ts`, `roles.guard.spec.ts`, `accounts.service.spec.ts`), API E2E (`app.e2e-spec.ts`) kiểm tra 401/403/thu hồi phiên ngay sau lock/reset password, và Playwright E2E (`checkout.spec.ts`, `operations.spec.ts`).

Tham chiếu: [SRS](../../requirements/srs.md), [UC-05](../../requirements/uc-checkout-spec.md).
