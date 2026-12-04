# Tài liệu Đặc tả Yêu cầu Hệ thống (SRS rút gọn) – BrewLite

Quy ước ưu tiên MoSCoW: **Must / Should / Could / Won't**. Mã tham chiếu: FR = chức năng, NFR = phi chức năng, UC = use-case.

## 1. Yêu cầu chức năng (FR)

| Mã | Nhóm | Tên | Mô tả | MoSCoW | UC |
|:--|:--|:--|:--|:--|:--|
| FR-01 | Menu | Xem danh sách sản phẩm | Hiển thị menu gồm hình, tên, giá, trạng thái còn/hết hàng; tìm kiếm, lọc nhóm, sắp xếp giá | Must | UC-01 |
| FR-02 | Chi tiết sản phẩm | Xem chi tiết, chọn size/topping | Chọn size S/M/L và topping; giá cập nhật theo tùy chọn | Must | UC-02 |
| FR-03 | Giỏ hàng | Quản lý giỏ hàng | Thêm/sửa số lượng/xóa; tự tính tổng; badge số lượng; gộp giỏ khách khi đăng nhập | Must | UC-03 |
| FR-04 | Xác thực & Phân quyền | Đăng ký / Đăng nhập / RBAC | Tạo tài khoản, đăng nhập, cấp JWT; bảo vệ route theo vai trò (`CUSTOMER`, `STAFF`, `ADMIN`) và `sessionVersion` | Must | UC-04 |
| FR-05 | Đặt đơn & Hủy đơn | Tạo hoặc hủy đơn chưa thanh toán | Từ giỏ hàng tạo đơn `PENDING` (giữ tồn kho 15 phút); cho phép hủy đơn chưa thanh toán (`DELETE /orders/:id`) | Must | UC-05 |
| FR-06 | Thanh toán | Thanh toán Ví/Thẻ mô phỏng | Chọn Ví/Thẻ, gọi mock; thành công → `PAID`, lỗi → `PAYMENT_FAILED`, timeout → `UNKNOWN` giữ chỗ để reconcile; hỗ trợ `Idempotency-Key` | Must | UC-05 |
| FR-07 | Lịch sử đơn | Xem xác nhận và lịch sử đơn | Hiển thị hóa đơn chi tiết, mã nhận món, trạng thái, lịch sử đơn tự động làm mới khi có đơn đang xử lý | Must | UC-06 |
| FR-08 | Quản lý trạng thái đơn | State machine đơn hàng | `PENDING → PAID → PREPARING → READY → COMPLETED`; chặn chuyển trạng thái không hợp lệ; hỗ trợ `PAYMENT_FAILED`, `CANCELLED` | Should | UC-05, UC-07 |
| FR-09 | Tồn kho | Kiểm soát tồn kho khi đặt đơn | Trừ tồn kho trong transaction (`pessimistic_write`), hoàn kho khi hủy/hết hạn/thất bại; không bán vượt tồn kho | Should | UC-05 |
| FR-10 | Khuyến mãi / Loyalty | Áp mã giảm giá, cộng điểm | Áp mã hợp lệ; cộng điểm sau khi đơn `PAID` | Could | UC-08 |
| FR-11 | Vận hành tại quầy | Barista xử lý đơn tại quầy | Giao diện `/staff` và API `/staff/orders` chuyển tuần tự `PAID → PREPARING → READY → COMPLETED` | Should | UC-07 |
| FR-12 | Quản trị cửa hàng | Quản trị tài khoản, tổng quan & thực đơn | Giao diện `/admin`, `/admin/menu` và API `/admin/overview`, `/admin/users`, `/admin/products` quản lý user, xem KPI và cập nhật món/tồn kho | Should | UC-09 |

### Tiêu chí chấp nhận (AC) theo FR

| FR | Tiêu chí chấp nhận (có thể kiểm chứng) |
|:--|:--|
| FR-01 | AC1: `GET /products` trả 200 theo thứ tự cố định, có id, tên, giá, ảnh, tồn kho. AC2: trang menu hiển thị lưới sản phẩm; có trạng thái loading/empty/error; tìm kiếm không dấu, lọc nhóm và sắp xếp giá. AC3: sản phẩm hết hàng được đánh dấu và không thêm được vào giỏ. |
| FR-02 | AC1: `GET /products/:id` trả 200 với chi tiết; id không tồn tại trả 404. AC2: chọn size M hoặc L thay đổi giá hiển thị theo bảng giá. AC3: chọn tối đa các topping hợp lệ, giá cộng đúng. |
| FR-03 | AC1: thêm sản phẩm làm tăng badge và tổng tiền. AC2: đổi số lượng cập nhật thành tiền; số lượng về 0 hoặc bấm xóa thì gỡ dòng. AC3: giỏ hàng rỗng hiển thị thông báo và vô hiệu nút Thanh toán. AC4: giỏ hàng giữ sau khi tải lại trang và tự gộp khi khách đăng nhập. |
| FR-04 | AC1: đăng ký email hợp lệ chưa tồn tại → 201 (`CUSTOMER`); email trùng → 409. AC2: đăng nhập đúng → nhận JWT; sai mật khẩu hoặc tài khoản bị khóa → 401. AC3: mật khẩu lưu dạng băm (`bcrypt`), không lưu rõ. AC4: khóa tài khoản hoặc đổi mật khẩu làm tăng `sessionVersion` và vô hiệu hóa JWT cũ ngay lập tức. |
| FR-05 | AC1: giỏ có ≥ 1 sản phẩm và đã đăng nhập → `POST /orders` tạo đơn `PENDING`, trả mã đơn và tổng tiền. AC2: dữ liệu không hợp lệ → 400. AC3: tổng tiền do server tính lại, không tin giá từ client. AC4: `DELETE /orders/:id` hủy đơn `PENDING`/`PAYMENT_FAILED` thuộc sở hữu và hoàn tồn kho. |
| FR-06 | AC1: thanh toán thành công → đơn `PAID`, hiển thị xác nhận kèm danh sách món và mã nhận món. AC2: thanh toán lỗi → đơn `PAYMENT_FAILED`, hoàn kho, cho phép thử lại với key mới. AC3: gửi lại cùng `Idempotency-Key` replay/reconcile cùng một attempt. AC4: phương thức ngoài Ví/Thẻ bị từ chối với 400. |
| FR-07 | AC1: sau thanh toán hiển thị mã đơn và trạng thái. AC2: `GET /orders/me` chỉ trả đơn của người dùng đăng nhập, sắp xếp mới nhất trước. AC3: chưa đăng nhập → 401. AC4: màn hình lịch sử tự động làm mới khi còn đơn chưa kết thúc và báo nổi bật khi đơn `READY`. |
| FR-08 | AC1: chuyển trạng thái hợp lệ tuần tự được chấp nhận. AC2: chuyển nhảy cóc hoặc từ trạng thái không hợp lệ (ví dụ `PENDING → READY`, `PAID → READY`) bị từ chối với `409 INVALID_ORDER_TRANSITION`. AC3: `COMPLETED` và `CANCELLED` là trạng thái kết thúc. |
| FR-09 | AC1: đặt số lượng vượt tồn kho bị từ chối (`409 OUT_OF_STOCK`). AC2: hai yêu cầu đồng thời cho lượng tồn cuối cùng chỉ một yêu cầu thành công. AC3: tạo đơn và trừ tồn kho trong cùng một transaction. |
| FR-10 | AC1: mã hợp lệ giảm đúng số tiền; mã sai/hết hạn bị từ chối. AC2: đơn `PAID` cộng điểm đúng quy tắc, mỗi đơn chỉ cộng một lần (chưa triển khai). |
| FR-11 | AC1: chỉ `STAFF` và `ADMIN` truy cập được `/staff/orders`; `CUSTOMER` bị từ chối 403. AC2: màn hình `/staff` hiển thị số lượng theo 4 trạng thái, hỗ trợ tìm kiếm theo mã đơn/tên khách và yêu cầu xác nhận khi giao đơn (`READY → COMPLETED`). |
| FR-12 | AC1: chỉ `ADMIN` truy cập được `/admin/overview`, `/admin/users`, `/admin/products`; `CUSTOMER`/`STAFF` bị từ chối 403. AC2: admin không thể tự khóa hoặc tự hạ quyền chính mình (409). AC3: thêm/sửa món kiểm tra trùng tên chuẩn hóa NFC (409) và cập nhật tồn kho dưới khóa hàng `pessimistic_write`. |

## 2. Yêu cầu phi chức năng (NFR)

| Mã | Nhóm | Mô tả | MoSCoW | Tiêu chí chấp nhận |
|:--|:--|:--|:--|:--|
| NFR-01 | Hiệu năng | API phản hồi nhanh; menu tải nhanh | Must | AC1: API đọc (`GET /products`) < 500 ms với dữ liệu mẫu. AC2: menu hiển thị nội dung < 2 giây trong mạng bình thường; font tự host không phụ thuộc mạng ngoài. |
| NFR-02 | Bảo mật | Bảo vệ tài khoản và dữ liệu | Must | AC1: mật khẩu băm `bcrypt` trước khi lưu. AC2: API nhạy cảm yêu cầu JWT hợp lệ + kiểm tra `RolesGuard`. AC3: input được validate (`class-validator`). AC4: có HTTP security headers (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`) và không lộ secret trong repo/log. |
| NFR-03 | Tính khả dụng / Khả dụng giao diện | Giao diện mobile-first/PWA, chạy trên trình duyệt phổ biến | Must | AC1: hiển thị đúng ở viewport 320–414 px không tràn ngang. AC2: có manifest PWA hợp lệ. AC3: chạy được trên Chrome/Safari/Firefox bản mới. AC4: sau khi tải menu thành công, shell, font và menu cache xem được offline; đặt hàng/thanh toán cần mạng. |
| NFR-04 | Khả năng triển khai | Đóng gói Docker, tự động hóa CI/CD | Must | AC1: `docker compose up` chạy web + api + db. AC2: CI chạy Install→Lint→Test→Build khi mở PR và chặn merge nếu fail. AC3: CD triển khai, chạy smoke test, có cơ chế rollback. |
| NFR-05 | Độ tin cậy / Quan sát | Health check và log | Should | AC1: `GET /health` trả 200 khi DB sẵn sàng. AC2: lỗi nghiệp vụ trả cấu trúc chuẩn `{ statusCode, code, message, timestamp, path }` không chứa secret. |
| NFR-06 | Bảo trì / Dữ liệu | Migration và seed tái tạo DB | Must | AC1: chạy migration + seed trên DB trống tạo lại được dữ liệu mẫu; hỗ trợ `SEED_DEMO_ACCOUNTS=true` cho local và `accounts:bootstrap` cho admin đầu tiên. |
| NFR-07 | Khả năng kiểm thử | Có unit, integration, E2E | Must | AC1: unit test cho nghiệp vụ quan trọng. AC2: integration test PostgreSQL cho đơn hàng/tồn kho/thanh toán. AC3: API HTTP E2E và Playwright browser E2E cho cả khách hàng, nhân viên và quản trị. |

## 3. Tiêu chí chấp nhận chung
- Mỗi FR Must/Should đã triển khai có test case tương ứng, được ghi trong ma trận truy vết.
- Dữ liệu đầu vào được validate ở cả frontend và backend.
- Lỗi hiển thị thông báo tiếng Việt thân thiện ở UI; API trả mã lỗi HTTP đúng ngữ nghĩa.

## 4. Sơ đồ use-case tổng quát
Source diagram: `docs/diagrams/use-case-overview.puml` (SVG đã xuất tại `docs/diagrams/use-case-overview.svg`).

## 5. Độ phủ nhóm yêu cầu tối thiểu theo đề

| Nhóm theo đề | Mã yêu cầu |
|:--|:--|
| Menu | FR-01 |
| Chi tiết sản phẩm | FR-02 |
| Giỏ hàng | FR-03 |
| Xác thực & Phân quyền | FR-04 |
| Đặt đơn & Hủy đơn | FR-05 |
| Thanh toán | FR-06 |
| Lịch sử đơn | FR-07 |
| Quản lý trạng thái đơn & Quầy | FR-08, FR-11 |
| Quản trị thực đơn & Tài khoản | FR-12 |
| Hiệu năng | NFR-01 |
| Bảo mật | NFR-02 |
| Tính khả dụng | NFR-03 (giao diện), NFR-05 (health/độ sẵn sàng) |
| Khả năng triển khai | NFR-04, NFR-06 |
