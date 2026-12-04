# BrewLite – Bối cảnh, Stakeholder và Phạm vi (Task 1.1)

## 1. Vấn đề nghiệp vụ

Khách hàng tại quầy cà phê thường phải xếp hàng để gọi món và thanh toán bằng tiền mặt, làm tăng thời gian chờ và dễ sai sót khi ghi đơn. **BrewLite** là web app mobile-first/PWA cho phép khách xem menu, chọn size/topping, quản lý giỏ hàng, đặt đơn và thanh toán không dùng tiền mặt (mô phỏng), sau đó theo dõi trạng thái đơn theo thời gian thực.

**Product Vision:** BrewLite giúp khách hàng đặt và thanh toán đồ uống không dùng tiền mặt chỉ trong vài chạm, giảm thời gian xếp hàng và nhận đơn nhanh tại quầy; đồng thời cung cấp cổng xử lý đơn tại quầy cho nhân viên và cổng quản trị tài khoản, thực đơn, tồn kho cho quản trị viên.

**Luồng nghiệp vụ chính:** Xem menu → Chọn tùy chọn → Giỏ hàng → Đặt đơn → Thanh toán → Theo dõi đơn → Xử lý tại quầy (Pha chế → Sẵn sàng → Đã giao).

## 2. Stakeholder

| Stakeholder | Vai trò | Mục tiêu / Kỳ vọng | Mức ảnh hưởng |
|:--|:--|:--|:--|
| Khách hàng (Customer) | Người dùng cuối | Đặt đồ uống nhanh, tùy chọn size/topping, thanh toán không tiền mặt, hủy đơn chưa thanh toán, theo dõi tiến độ nhận món | Cao |
| Nhân viên quầy / Barista (`STAFF`) | Người xử lý đơn | Tiếp nhận đơn đã thanh toán và cập nhật trạng thái pha chế tại `/staff` (`PAID → PREPARING → READY → COMPLETED`) | Cao |
| Quản trị viên (`ADMIN`) | Quản lý cửa hàng / PO | Theo dõi tổng quan vận hành, quản lý tài khoản nhân viên/khách (`/admin`) và quản lý thực đơn/tồn kho (`/admin/menu`) | Cao |
| Giảng viên / Khách hàng nghiệm thu | Người chấm | Đánh giá quy trình, sản phẩm, mức đáp ứng tiêu chí Assignment 2 | Cao |
| Nhóm phát triển (Development Team) | Sinh viên thực hiện | Phân tích, thiết kế, lập trình, kiểm thử, triển khai và bàn giao | Cao |
| Đơn vị thanh toán (Payment Provider) | Dịch vụ bên ngoài | Xử lý giao dịch Ví/Thẻ; trong bài được **mô phỏng bằng mock** | Trung bình |

## 3. Phạm vi

### 3.1 Trong phạm vi đã triển khai (In-scope)
- Đăng ký, đăng nhập (JWT, `bcrypt`, kiểm tra `sessionVersion` và `isActive` trên mọi request được bảo vệ).
- Phân quyền 3 vai trò (`CUSTOMER`, `STAFF`, `ADMIN`) với `RolesGuard` và script khởi tạo admin (`accounts:bootstrap`).
- Xem menu, tìm kiếm không dấu tiếng Việt, lọc nhóm món, sắp xếp giá, xem chi tiết sản phẩm, chọn size (S/M/L) và topping.
- Quản lý giỏ hàng (thêm/sửa số lượng/xóa, tự tính tổng, gộp giỏ khách vãng lai khi đăng nhập).
- Tạo đơn hàng (`PENDING`), giữ tồn kho 15 phút (`InventoryReservation`), hủy đơn chưa thanh toán (`DELETE /orders/:id`) và thanh toán Ví/Thẻ mô phỏng với `Idempotency-Key` riêng + reconcile timeout.
- Hiển thị xác nhận đơn chi tiết, mã nhận món và lịch sử đơn có tự động cập nhật trạng thái.
- Cổng nhân viên (`/staff`) lọc theo trạng thái, tìm theo mã đơn/tên khách, chuyển trạng thái tuần tự có xác nhận giao đơn.
- Cổng quản trị (`/admin`, `/admin/menu`) xem KPI tổng quan vận hành, quản lý tài khoản (tạo, sửa, đổi vai trò, đặt lại mật khẩu, khóa/mở khóa) và quản lý thực đơn/tồn kho (thêm món, sửa giá/ảnh, nhập kho).
- Validate dữ liệu ở frontend và backend; HTTP security headers + CSP; Docker Compose, CI/CD, triển khai production qua HTTPS, health check.

### 3.2 Phạm vi mở rộng (Could / sau Assignment 2)
- Khuyến mãi (Promotion) và điểm thưởng (Loyalty) – mới dừng ở mức mô hình domain kế hoạch.

### 3.3 Ngoài phạm vi (Out-of-scope / Won't)
- Tích hợp cổng thanh toán thật (VNPay/MoMo/Stripe thật); chỉ dùng mock.
- Ứng dụng native iOS/Android (chỉ web mobile-first/PWA).
- Giao hàng tận nơi, quản lý nhiều chi nhánh.

## 4. Giả định
- Người dùng có thiết bị di động hoặc trình duyệt hiện đại và kết nối Internet ổn định (duyệt menu cache khi offline, checkout/vận hành cần mạng).
- Cổng thanh toán là mock, luôn phản hồi trong thời gian hợp lý (có thể giả lập lỗi/timeout để kiểm thử).
- Dữ liệu menu và tồn kho được nạp qua seed/migration và có thể bổ sung qua `/admin/menu`.
- Deployment target đã thống nhất là Vercel cho Next.js, Render Web Service cho NestJS và Render PostgreSQL managed; Docker Compose chỉ dành local/testing. Xem [deployment runbook](../deployment.md).

## 5. Ràng buộc
- Công nghệ bắt buộc: **Next.js** (mobile-first/PWA), **NestJS**, **PostgreSQL**, **Docker**.
- Mọi thay đổi tài liệu/sơ đồ đi qua commit/pull request; secret không được nằm trong repository hoặc log CI.
- Phải có URL production HTTPS hoạt động tại thời điểm chấm.

## 6. Rủi ro ban đầu

| Mã | Rủi ro | Khả năng | Tác động | Biện pháp giảm thiểu |
|:--|:--|:--|:--|:--|
| R-01 | Nền tảng deploy miễn phí hết hạn/ngừng dịch vụ | Trung bình | Cao | Chốt platform sớm, có phương án dự phòng |
| R-02 | Chậm tiến độ do task phụ thuộc tuần tự | Cao | Cao | Chốt SRS/UC-05 sớm, review chéo, họp ngắn hằng tuần |
| R-03 | Tài liệu, sơ đồ và code mâu thuẫn nhau | Trung bình | Trung bình | Ma trận truy vết cập nhật đồng bộ với code/test |
| R-04 | Lỗi thanh toán lặp/đơn trùng | Trung bình | Cao | Idempotency-Key + integration test |
| R-05 | Lỗi tích hợp FE–BE cuối kỳ | Trung bình | Cao | Chốt API contract sớm, docker-compose + E2E test |
| R-06 | Lộ secret trong repo/log | Thấp | Cao | Chỉ commit `.env.example`, dùng GitHub Secrets |
