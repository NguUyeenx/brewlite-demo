# BrewLite – Ứng dụng đặt cà phê không dùng tiền mặt

Web app mobile-first/PWA cho phép khách hàng xem menu, chọn size/topping, quản lý giỏ hàng, đặt đơn, thanh toán mô phỏng (Ví/Thẻ) và theo dõi đơn hàng. Service worker hỗ trợ duyệt menu đã cache khi offline; checkout cần kết nối mạng.

> Môn Công nghệ Phần mềm – Assignment 2 – Nhóm 6.

## Liên kết nhanh

| Mục | Liên kết |
|:--|:--|
| Frontend (URL production hiện tại) | [https://brew-lite2-9bg7.vercel.app/](https://brew-lite2-9bg7.vercel.app/) |
| Frontend (alias cũ) | [https://brew-lite2-17cf.vercel.app/](https://brew-lite2-17cf.vercel.app/) |
| API | [https://brew-lite2-backend.onrender.com](https://brew-lite2-backend.onrender.com) — `GET /products` returned 9 products (2026-11-15) |
| Health check | [https://brew-lite2-backend.onrender.com/health](https://brew-lite2-backend.onrender.com/health) — HTTP 200, database connected (2026-11-15) |
| Video demo | [Bản demo checkout local (WebM)](docs/evidence/brewlite-checkout-demo.webm) — API dùng test double, không phải production |
| Release notes | `docs/release-notes.md` |
| Sprint retrospective | `docs/sprint-retrospective.md` — dự kiến 2026-11-16; pre-read của nhóm, cần xác nhận sau buổi họp |

## Công nghệ

| Thành phần | Công nghệ |
|:--|:--|
| Frontend | Next.js (mobile-first/PWA, hỗ trợ menu đã cache khi offline), production trên Vercel |
| Backend | NestJS, production trên Render |
| Cơ sở dữ liệu | PostgreSQL (Render managed production; Compose local/testing) |
| Đóng gói | Docker, Docker Compose (local/testing) |
| CI/CD | GitHub Actions → Render API + Vercel CLI |

## Luồng nghiệp vụ

Xem menu → Chọn size/topping → Giỏ hàng → Đặt đơn → Thanh toán (mock) → Theo dõi đơn.

## Cấu trúc repository

```
brewlite/
├── apps/
│   ├── web/                      # Frontend (Next.js App Router + PWA)
│   │   ├── src/
│   │   │   ├── app/              # Routes (/, /staff, /admin, /admin/menu), layout, manifest
│   │   │   ├── components/       # UI components (storefront/, operations/, account/, pwa/)
│   │   │   └── lib/              # HTTP client (api.ts) & session store (session.ts)
│   │   └── e2e/                  # Playwright Chromium E2E tests
│   └── api/                      # Backend (NestJS modular monolith + TypeORM)
│       ├── src/                  # Domain modules (auth, users, products, pricing, orders, inventory, payments, operations)
│       └── test/                 # NestJS HTTP E2E tests
├── docs/                         # SRS, UML diagrams, architecture, ADRs, deployment runbook
├── scripts/                      # Ubuntu deploy & rollback scripts
├── tests/                        # Test index
├── .github/workflows/            # ci.yml, cd.yml
├── docker-compose.yml            # Local full-stack Compose
├── docker-compose.prod.yml       # Ubuntu + Caddy + optional Cloudflare Tunnel Compose
├── Caddyfile                     # Single-origin reverse proxy (/ -> web, /api/* -> api)
├── run.bat                       # Windows interactive & CLI runner (Frontend / Backend / Docker)
└── README.md
```

## Yêu cầu môi trường

- Node.js >= 22 LTS (khuyến nghị 22.x hoặc 24.9+) và npm
- Docker và Docker Compose v2
- Git

## Chạy local

### Cách 1: Docker Compose (khuyến nghị)

```bash
git clone https://github.com/nguyentriet2k69-lang/brew-lite2.git
cd brew-lite2
cp .env.example .env
docker compose up --build --wait
```

PowerShell equivalent for the environment file:

```powershell
Copy-Item .env.example .env
docker compose up --build --wait
```

Sau khi chạy:

| Dịch vụ | Địa chỉ |
|:--|:--|
| Web | http://localhost:3000 |
| API | http://localhost:3001 |
| Health | http://localhost:3001/health |

Compose chờ PostgreSQL healthy rồi áp dụng migration và seed idempotent trước khi mở API. PostgreSQL chỉ bind vào loopback; cấu hình local này không dùng làm cấu hình production.

Nếu host đã dùng cổng 5432, đổi cổng bind local mà không đổi kết nối nội bộ Compose:

```powershell
$env:POSTGRES_HOST_PORT = '5434'
docker compose up --build --wait
```

### Cách 2: Chạy từng phần

```bash
# Database
docker compose up -d db

# Backend
cd apps/api
npm install
npm run migration:run
npm run seed
npm run start:dev

# Frontend (terminal khác)
cd apps/web
npm install
npm run dev
```

## Biến môi trường

Chỉ commit `.env.example`; **không** commit `.env` hoặc secret thật.

| Biến | Mô tả | Ví dụ |
|:--|:--|:--|
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL trong Compose | Xem `.env.example` |
| `POSTGRES_PASSWORD` | Mật khẩu DB local, đồng bộ với `DATABASE_URL` | Placeholder local trong `.env.example` |
| `JWT_SECRET` | Khóa ký JWT, tối thiểu 32 bytes UTF-8 | Tạo giá trị riêng, không dùng placeholder production |
| `JWT_EXPIRES_IN` | Thời hạn token | `1d` |
| `MOCK_PAYMENT_RESULT` | Kết quả mock gateway (`success` / `failure`) | `success` |
| `SEED_DEMO_ACCOUNTS` | Bật `true` ở local để seed sẵn 3 tài khoản demo (`admin@brew.vn`, `staff@brew.vn`, `user@brew.vn`, mật khẩu `12345678`); không bật ở production | `true` (local) |
| `NEXT_PUBLIC_API_URL` | URL API mà browser truy cập được; production cần HTTPS public domain | `http://localhost:3001` |
| `API_HOST_PORT`, `WEB_HOST_PORT` | Cổng host chỉ bind loopback | `3001`, `3000` |

## API chính

### Tài khoản và vận hành tại quầy

| Vai trò | Thao tác |
|:--|:--|
| Khách hàng | Tự đăng ký, tìm/lọc/sắp xếp món, xem giá theo size/topping, xác nhận đơn, hủy đơn chưa thanh toán, chọn Ví hoặc Thẻ mô phỏng và theo dõi tiến độ nhận món tự động cập nhật |
| Nhân viên | Vào `/staff` để tìm đơn theo mã hoặc tên khách, lọc theo trạng thái và xử lý đơn đã thanh toán từ lúc pha chế đến lúc giao |
| Quản trị viên | Vào `/admin` xem KPI tổng quan vận hành và quản lý tài khoản; vào `/admin/menu` thêm món mới, sửa giá/ảnh và nhập tồn kho (`+10 kho`). Có quyền vào `/staff` |

Tạo admin đầu tiên sau khi áp dụng migration. Đặt `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL` và `BOOTSTRAP_ADMIN_PASSWORD` trong môi trường chạy, rồi từ thư mục `apps/api` chạy:

```sh
npm run build
npm run accounts:bootstrap
```

Với Compose, sau khi API healthy, có thể chạy lệnh sau từ thư mục gốc với ba biến môi trường đã đặt:

```sh
docker compose exec -e BOOTSTRAP_ADMIN_NAME -e BOOTSTRAP_ADMIN_EMAIL -e BOOTSTRAP_ADMIN_PASSWORD api npm run accounts:bootstrap
```

Sau khi đăng nhập admin, dùng màn hình quản lý để tạo tài khoản nhân viên và khách hàng mẫu. Nếu nhóm đã có admin hoạt động, lệnh khởi tạo kết thúc mà không tạo thêm tài khoản.

Để tập demo, dùng hai hồ sơ trình duyệt hoặc một cửa sổ thường và một cửa sổ ẩn danh cho khách và nhân viên. Khách **xác nhận đơn** để xem tổng tiền từ API. Đơn xuất hiện tại quầy khi API ghi nhận thanh toán thành công. Nhân viên bấm **Nhận đơn và pha chế → Báo sẵn sàng → Xác nhận đã giao**, rồi xác nhận có giao đơn. Khách mở lịch sử và bấm **Cập nhật trạng thái** để đối chiếu.

### Danh sách endpoint

| Method | Endpoint | Mô tả | Xác thực |
|:--|:--|:--|:--|
| GET | `/products` | Danh sách sản phẩm | Không |
| GET | `/products/:id` | Chi tiết sản phẩm | Không |
| GET | `/pricing/options` | Danh sách size/topping và phụ thu | Không |
| POST | `/auth/register` | Đăng ký | Không |
| POST | `/auth/login` | Đăng nhập, trả JWT | Không |
| GET | `/auth/me` | Thông tin tài khoản và vai trò hiện tại | JWT |
| PATCH | `/auth/me` | Tự cập nhật họ tên và/hoặc email (yêu cầu mật khẩu hiện tại khi đổi email, thu hồi JWT cũ) | JWT |
| PATCH | `/auth/me/password` | Tự đổi mật khẩu bằng mật khẩu hiện tại (thu hồi JWT cũ, cấp lại token mới) | JWT |
| POST | `/orders` | Tạo đơn (PENDING), cần header `Idempotency-Key` | JWT |
| GET | `/orders/:id` | Chi tiết đơn của người dùng hiện tại | JWT |
| GET | `/orders/me` | Lịch sử đơn của tôi | JWT |
| DELETE | `/orders/:id` | Hủy đơn của mình khi đơn chưa thanh toán hoặc đã thất bại | JWT |
| POST | `/payments` | Thanh toán mock, cần `Idempotency-Key` riêng | JWT |
| GET | `/payments/:id` | Đọc trạng thái payment để reconcile/poll | JWT |
| GET | `/admin/overview` | Thống kê doanh thu, hàng đợi, tồn kho và tài khoản | Admin |
| GET, POST | `/admin/users` | Xem danh sách hoặc tạo tài khoản | Admin |
| PUT | `/admin/users/:id` | Cập nhật tên, vai trò, trạng thái tài khoản và mật khẩu tùy chọn | Admin |
| GET, POST | `/admin/products` | Danh sách món kèm bộ đếm tồn kho hoặc thêm món mới | Admin |
| PATCH | `/admin/products/:id` | Cập nhật thông tin, giá hoặc tồn kho sản phẩm | Admin |
| GET | `/staff/orders` | Danh sách đơn đã thanh toán và đơn tại quầy | Nhân viên hoặc admin |
| PATCH | `/staff/orders/:id/status` | Chuyển đơn sang bước pha chế, sẵn sàng hoặc đã giao | Nhân viên hoặc admin |
| GET | `/health` | Kiểm tra sức khỏe hệ thống | Không |

## Kiểm thử

```powershell
# Run from repository root
docker compose -p brew-lite2-test -f docker-compose.test.yml up -d --wait

# Unit tests (run like CI, without TEST_DATABASE_URL)
Remove-Item Env:TEST_DATABASE_URL -ErrorAction SilentlyContinue
Push-Location apps\api
npm run test -- --runInBand

# PostgreSQL integration + API E2E
$env:TEST_DATABASE_URL = 'postgresql://brewlite_test@127.0.0.1:5433/brewlite_test'
npm run test:integration
npm run test:e2e
Remove-Item Env:TEST_DATABASE_URL
Pop-Location
docker compose -p brew-lite2-test -f docker-compose.test.yml down

# Lint và build
Push-Location apps\api
npm run lint
npm run build
Pop-Location
Push-Location apps\web
$env:NEXT_PUBLIC_API_URL = 'http://127.0.0.1:4174'
npm run lint
npm run build
npx playwright install chromium # chạy một lần trên máy mới
npm run test:e2e
Remove-Item Env:NEXT_PUBLIC_API_URL
Pop-Location
```

Test API nằm trong `apps/api/src/**/*.spec.ts` và `apps/api/test/`; Playwright browser E2E chạy từ `apps/web/e2e/` với API test double cô lập. Thư mục `tests/` ở root là test index. Xem [test index](tests/README.md) và [ma trận truy vết](docs/traceability-matrix.md).

## CI/CD

- **CI** (`.github/workflows/ci.yml`): chạy khi mở/cập nhật PR: Install → Lint → Unit → PostgreSQL integration/API E2E → Build → Chromium browser E2E. [GitHub Actions run #9](https://github.com/nguyentriet2k69-lang/brew-lite2/actions/runs/43697256916) on `main` passed on 2026-11-15. Cần bật branch protection và required checks `API`, `Web` trong GitHub Settings.
- **CD** (`.github/workflows/cd.yml`): sau verify, deploy đúng commit SHA lên Render, chờ live + API smoke, deploy web production qua Vercel CLI, rồi kiểm tra HTTPS và CORS preflight. [Run #4, attempt 4](https://github.com/nguyentriet2k69-lang/brew-lite2/actions/runs/43715225746) xác nhận project ID đã đúng; Verify, Render deploy và API smoke pass. Vercel deploy fail vì CLI chạy trong `apps/web` trong khi project đã đặt Root Directory là `apps/web` (đường dẫn bị ghép thành `apps/web/apps/web`). Rollback Render tiếp đó nhận HTTP 500. Kiểm tra tiếp theo trong phiên này, API health/products đều trả HTTP 200. Workflow hiện chạy Vercel CLI từ repository root và ghi rõ mã HTTP cùng thông tin lỗi của Render khi rollback không thành công; cần CD run mới để xác minh.
- Production architecture đã thống nhất là Vercel + Render; Compose chỉ dùng local/testing. The two Vercel domains and Render API are currently reachable: web root/manifest/icons and API health/products returned HTTP 200, and CORS preflight passed for both web origins on 2026-11-15. Production checkout has not been exercised.

## Triển khai và Rollback

Chi tiết và cấu hình provider: `docs/deployment.md`. Nền tảng production: Vercel (web), Render (API + PostgreSQL managed). `docs/production.env.example`, `docker-compose.prod.yml`, `Caddyfile` và `scripts/*production.sh` là cấu hình Ubuntu cũ đã retire; không dùng để deploy.

**Deploy và rollback:**

Deploy production tự động qua GitHub Actions sau khi cấu hình GitHub Environment `production`, Render service/database và Vercel project. Đặt `NEXT_PUBLIC_API_URL` trên Vercel và `CORS_ORIGIN` trên Render API theo đúng hai origin. Không đưa secrets vào repo hoặc chat.

**Rollback (tóm tắt):**
1. Tự động: CD rollback web bằng Vercel CLI và API bằng Render API nếu rollout/smoke thất bại.
2. Thủ công: dùng `vercel rollback` cho web hoặc mục rollback trong Render Deploys cho API; hướng dẫn chi tiết ở [deployment runbook](docs/deployment.md).
3. Rollback ứng dụng không đảo migration/schema hoặc khôi phục PostgreSQL. Migration phải backward-compatible; backup/restore phụ thuộc plan và quy trình của Render.

## Tài liệu

| Tài liệu | Đường dẫn |
|:--|:--|
| Bối cảnh, stakeholder, phạm vi | `docs/requirements/context-and-scope.md` |
| SRS rút gọn (FR/NFR/MoSCoW/AC) | `docs/requirements/srs.md` |
| Đặc tả UC-05 | `docs/requirements/uc-checkout-spec.md` |
| Sơ đồ UML, deployment | `docs/diagrams/` |
| Kiến trúc và ADR | `docs/architecture/` |
| Ma trận truy vết | `docs/traceability-matrix.md` |

## Quy trình làm việc nhóm

- **Nhánh:** `main` là production; `develop` là nhánh tích hợp; dùng `feature/<issue>-<short-name>`, `fix/<issue>-<short-name>` hoặc `hotfix/<short-name>`. Không push trực tiếp vào `main`/`develop`.
- **Bảo vệ nhánh:** bật PR bắt buộc, ít nhất 1 approval không phải tác giả và yêu cầu cả hai status check `API` và `Web` trong `.github/workflows/ci.yml` trước khi merge; dismiss approval cũ khi có commit mới.
- **Commit:** Conventional Commits `type(scope): imperative summary`, ví dụ `feat(api): add product endpoint`. Type tối thiểu: `feat`, `fix`, `docs`, `test`, `refactor`, `ci`, `chore`; dùng `!`/`BREAKING CHANGE` khi không tương thích.
- **Pull request:** dùng `.github/pull_request_template.md`, liên kết issue, ghi lệnh kiểm thử và minh chứng; thêm ảnh nếu thay đổi UI.
- **Definition of Done:** acceptance criteria đạt; lint, unit/integration/E2E liên quan và build pass; migration/rollback an toàn; tài liệu và traceability cập nhật; không có secret; PR đã review và CI bắt buộc xanh.

## Nhóm thực hiện

| TV | Họ tên | Vai trò |
|:--|:--|:--|
| TV1 | Nguyễn Minh Triết | Requirements Owner |
| TV2 | Nguyễn Tiến Anh | Modeling Owner |
| TV3 | Bùi Hải Dương | Architecture Owner |
| TV4 | Nguyễn Trọng Nguyễn | Frontend Owner |
| TV5 | Tất Hòa Tường | Backend Owner |
| TV6 | Vũ Tiến Thịnh | DevOps & Quality Owner |

## Checklist nộp bài

- [x] Requirements + SRS
- [x] Use-case diagram + đặc tả UC-05
- [x] Activity diagram (hết hàng, chưa đăng nhập, payment success/failure/unknown)
- [x] Sequence diagram (JWT, transaction, alt, separate idempotency keys)
- [x] Class diagram domain
- [x] Kiến trúc + ADR (ADR-005 được ADR-006 thay thế)
- [x] Deployment diagram và production platform Vercel + Render được ghi tài liệu
- [x] Repository đúng cấu trúc + tài liệu
- [x] MVP Sprint 1 (menu chạy được)
- [x] CI + minh chứng success/fail (local; xem `docs/evidence/`)
- [x] MVP Sprint 2 flow UI đã nối menu/cart/auth/order/payment/history; browser smoke thủ công pass
- [x] API unit (31 suites / 135 tests pass trên Node 22) + PostgreSQL integration (9/9) + API E2E (2/2) + browser E2E (8/8 local)
- [x] `docker compose up --build --wait` local; API/Web/DB healthy và HTTP smoke pass
- [x] Migration/seed trên PostgreSQL local Compose + `/health`
- [x] CD workflow code/configuration cho Vercel + Render
- [ ] Automated production release chưa hoàn tất: CD run #4 attempt 4 deploy Render/API smoke pass, Vercel lỗi root directory và Render rollback API trả HTTP 500. PR #10 đã qua CI; cần merge và CD run mới để xác minh deploy production.
- [x] Frontend HTTPS, manifest và icons trả HTTP 200 trên cả hai Vercel domains
- [x] Production API health/products trả HTTP 200; products có 9 items
- [x] Production CORS preflight cho hai web origins
- [ ] Production checkout chưa chạy
- [ ] Render PostgreSQL access, backup/restore và production migration đã xác minh
- [x] Không thêm secret production vào repo; runtime secrets nằm ngoài Git
- [x] Release notes + README + rollback
- [x] Video demo checkout end-to-end (local, API test double; không có narration)
- [ ] Sprint Review + Retrospective
- [x] Ma trận truy vết TV1 phản ánh FR/NFR → UC → thiết kế → Code/API → Test và các gap còn lại
- [ ] Lịch sử Git rõ ràng + cấp quyền truy cập cho giảng viên
- [x] PWA manifest/icons + service worker cache shell/menu for offline browsing (checkout still requires network)
- [x] Manual viewport smoke ở 360/390/414 px; không tràn ngang
- [x] Automated browser E2E wired into CI/CD workflows; GitHub CI run #9 passed. CD run #4 attempt 4 accepted the correct Vercel project ID, but Vercel deployment failed because its configured root directory was applied twice; the Render rollback API returned HTTP 500. PR #10 CI passed; production CD verification is pending merge and rerun.
- [x] Regenerated SVG previews for PlantUML sources
## Minh chứng (Evidence)

### 1. Giao diện MVP Sprint 1 (Menu)
![Menu UI](docs/evidence/menu-ui.png)

### 2. Tài liệu API (Swagger)
![Swagger](docs/evidence/swagger.png)

### 3. Health Check
![Health](docs/evidence/health.png)

### 4. Video demo
[Xem/tải video checkout (WebM)](docs/evidence/brewlite-checkout-demo.webm) — bản quay local bằng Playwright, backend API test double.
