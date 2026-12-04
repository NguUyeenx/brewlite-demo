# BrewLite — Hệ thống Đặt Cà phê Không Dùng Tiền Mặt

![Next.js](https://img.shields.io/badge/Next.js-16.4-111827?style=flat-square&logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-19.3-0F172A?style=flat-square&logo=react&logoColor=61DAFB)
![NestJS](https://img.shields.io/badge/NestJS-12.0-B91C1C?style=flat-square&logo=nestjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-1D4ED8?style=flat-square&logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose%20v2-0369A1?style=flat-square&logo=docker&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-E2E-15803D?style=flat-square)

Ứng dụng web **mobile-first / PWA** cho quán cà phê với phân quyền đầy đủ **Khách hàng – Nhân viên quầy – Quản trị viên**: duyệt thực đơn (hỗ trợ cache offline qua Service Worker), tùy chỉnh size/topping, giữ chỗ tồn kho chống bán quá số lượng, thanh toán mô phỏng có idempotency key, theo dõi tiến độ pha chế theo thời gian thực và tự quản lý hồ sơ tài khoản.

> **Đồ án môn Công nghệ Phần mềm — Assignment 2 — Nhóm 6** · Trường Đại học Sài Gòn (SGU)

---

## Mục lục

- [Tính năng theo vai trò](#tính-năng-theo-vai-trò)
- [Kiến trúc hệ thống & Công nghệ](#kiến-trúc-hệ-thống--công-nghệ)
- [Cấu trúc Monorepo](#cấu-trúc-monorepo)
- [Khởi chạy nhanh trên máy cá nhân](#khởi-chạy-nhanh-trên-máy-cá-nhân)
- [Bảng điều khiển `run.bat` (Windows)](#bảng-điều-khiển-runbat-windows)
- [Biến môi trường](#biến-môi-trường)
- [API Endpoints chính](#api-endpoints-chính)
- [Kiểm thử & Chất lượng mã nguồn](#kiểm-thử--chất-lượng-mã-nguồn)
- [Triển khai Production & Rollback](#triển-khai-production--rollback)
- [Tài liệu kỹ thuật & Quy trình nhóm](#tài-liệu-kỹ-thuật--quy-trình-nhóm)
- [Nhóm thực hiện](#nhóm-thực-hiện)
- [Minh chứng (Evidence)](#minh-chứng-evidence)

---

## Tính năng theo vai trò

| Vai trò | Tuyến đường | Chức năng chính |
|---|---|---|
| **Khách hàng (`CUSTOMER`)** | `/` | Tự đăng ký/đăng nhập, tìm kiếm & lọc thực đơn, tính giá động theo size/topping từ server, giỏ hàng, đặt đơn (`PENDING`) kèm giữ chỗ tồn kho, hủy đơn chưa thanh toán, thanh toán mô phỏng (Ví/Thẻ), theo dõi tiến độ pha chế, tự đổi họ tên/email/mật khẩu |
| **Nhân viên (`STAFF`)** | `/staff` | Xem hàng đợi đơn đã thanh toán tại quầy, tìm theo mã đơn hoặc tên khách, lọc theo trạng thái và cập nhật vòng đời pha chế (`Nhận đơn & pha chế` → `Sẵn sàng` → `Đã giao`), tự cập nhật hồ sơ & mật khẩu |
| **Quản trị viên (`ADMIN`)** | `/admin`, `/admin/menu`, `/staff` | Dashboard KPI tổng quan (doanh thu, đơn hàng, tồn kho, tài khoản), tạo/cập nhật/khóa tài khoản & phân quyền, thêm món mới, sửa giá/ảnh, nhập tồn kho (`+10 kho`), vận hành hàng đợi quầy |

**Luồng đặt món chuẩn:**
`Xem menu` → `Chọn size / topping` → `Giỏ hàng` → `Xác nhận đơn (giữ chỗ kho)` → `Thanh toán (Idempotency-Key)` → `Pha chế tại quầy` → `Hoàn tất giao món`

---

## Kiến trúc hệ thống & Công nghệ

```mermaid
flowchart LR
  Client["Client Browser (PWA / Mobile / Desktop)"]
  Tunnel["Cloudflare Tunnel (Tùy chọn HTTPS)"]
  Proxy["Caddy Reverse Proxy (:80 / :443)"]
  Web["Frontend · apps/web (Next.js 16 · :3000)"]
  Api["Backend · apps/api (NestJS 12 · :3001)"]
  Db[("PostgreSQL 15 (Internal Network · :5432)")]

  Client -->|"HTTP / HTTPS"| Proxy
  Client -.->|"https://*.trycloudflare.com"| Tunnel
  Tunnel --> Proxy
  Proxy -->|"/"| Web
  Proxy -->|"/api/*"| Api
  Api -->|"TypeORM + Migrations"| Db
```

| Tầng | Công nghệ | Vai trò |
|---|---|---|
| **Frontend** | Next.js 16.4 (App Router), React 19, Tailwind CSS 4, PWA Service Worker | Giao diện mobile-first, cache menu offline, tách rõ 3 tầng `app/` – `lib/` – `components/` |
| **Backend** | NestJS 12, TypeORM, Passport JWT, Class-Validator, Swagger (`/api-docs`) | Modular monolith chia theo domain, RBAC, transaction giữ chỗ tồn kho & idempotency |
| **Cơ sở dữ liệu** | PostgreSQL 15 (Alpine) | Lưu trữ `users`, `product`, `orders`, `order_items`, `inventory_reservations`, `payment_attempts` |
| **Reverse Proxy & Infra** | Docker Compose v2, Caddy 2, Cloudflare Tunnel | Triển khai single-origin trên Ubuntu Server 24.04 LTS; mạng DB cô lập (`internal: true`) |
| **Kiểm thử & CI/CD** | Jest, Supertest, Oxlint, ESLint, Playwright, GitHub Actions | Tự động hóa Lint, Unit, PostgreSQL Integration, HTTP E2E và Browser E2E |

---

## Cấu trúc Monorepo

```text
brewlite-demo/
├── apps/
│   ├── web/                          # FRONTEND — Next.js App Router + Tailwind + PWA
│   │   ├── src/
│   │   │   ├── app/                  # Chỉ Routing (/, /staff, /admin, /admin/menu), layout, manifest, global CSS
│   │   │   ├── lib/                  # Tầng giao tiếp HTTP (api.ts) & quản lý JWT session (session.ts)
│   │   │   └── components/           # UI gom theo tính năng (storefront/, operations/, account/, pwa/)
│   │   ├── public/                   # Fonts nội bộ, SVG icons, Service Worker (sw.js)
│   │   └── e2e/                      # Playwright Chromium E2E + mock-api-server
│   │
│   └── api/                          # BACKEND — NestJS Modular Monolith + TypeORM
│       ├── src/
│       │   ├── auth/                 # JWT auth, RBAC guards, self-service profile/password
│       │   ├── users/                # Entity & service quản lý tài khoản, sessionVersion
│       │   ├── products/             # Danh mục món, entity & dto/
│       │   ├── pricing/              # Cấu hình size, topping & tính giá chuẩn server
│       │   ├── inventory/            # Giữ chỗ tồn kho (reservation) & scheduler hết hạn
│       │   ├── orders/               # Tạo/hủy/tra cứu đơn hàng với Idempotency-Key
│       │   ├── payments/             # Thanh toán mô phỏng & reconciliation polling
│       │   ├── operations/           # Nghiệp vụ quầy (Staff) & quản trị (Admin)
│       │   ├── config/               # Validate biến môi trường runtime
│       │   └── database/             # TypeORM migrations
│       └── test/                     # NestJS HTTP E2E tests
│
├── docs/                             # SRS, sơ đồ UML, kiến trúc, ADR, hướng dẫn triển khai
├── scripts/                          # Script deploy & rollback trên Ubuntu Server
├── tests/                            # Chỉ mục chiến lược kiểm thử
├── .github/workflows/                # CI (ci.yml) & CD (cd.yml)
├── docker-compose.yml                # Full-stack cục bộ (db + api + web)
├── docker-compose.prod.yml           # Production Ubuntu (db + api + web + Caddy + tunnel)
├── docker-compose.test.yml           # PostgreSQL cô lập cho integration/E2E tests
├── Caddyfile                         # Reverse proxy single-origin (/ → web, /api/* → api)
└── run.bat                           # Trình điều khiển nhanh cho Windows (Full Stack / BE / FE / DB)
```

---

## Khởi chạy nhanh trên máy cá nhân

### Yêu cầu môi trường

- **Chạy bằng Docker (khuyên dùng)**: **Git** và **Docker Desktop** (Compose v2) — không cần cài Node.js.
- **Chạy Dev hot-reload / viết code**: thêm **Node.js 22 LTS** (hoặc mới hơn).

### Cách 1 — Chạy toàn bộ bằng Docker (nhanh nhất)

```bash
git clone https://github.com/NguUyeenx/brewlite-demo.git
cd brewlite-demo
```

- **Windows**: nhấp đúp [`run.bat`](run.bat) → nhập **`1`** (tự tạo `.env`, build & bật đủ PostgreSQL + Backend + Frontend, chạy migration + seed và tự mở trình duyệt).
- **macOS / Linux**:
  ```bash
  cp .env.example .env
  docker compose up --build -d --wait
  ```

*(Nếu cổng `5432` trên máy đang bận, đổi cổng host mà không ảnh hưởng mạng Docker nội bộ: `POSTGRES_HOST_PORT=5434 docker compose up --build -d --wait`.)*

### Cách 2 — Chạy Dev hot-reload tách riêng Backend & Frontend

1. **Cài thư viện 1 lần đầu sau khi clone**:
   ```bash
   cp .env.example .env
   npm --prefix apps/api ci
   npm --prefix apps/web ci
   ```
   *(Cài thêm Chromium 1 lần nếu chạy Playwright E2E trên máy: `npx --prefix apps/web playwright install chromium`.)*

2. **Chạy 2 terminal song song**:
   - **Windows**: Terminal 1 chạy `run.bat be` (hoặc chọn `4`) · Terminal 2 chạy `run.bat fe` (hoặc chọn `6`).
   - **macOS / Linux**:
     ```bash
     # Terminal 1 — Database + Backend (:3001)
     docker compose up -d --wait db
     npm --prefix apps/api run migration:run
     npm --prefix apps/api run seed
     npm --prefix apps/api run start:dev

     # Terminal 2 — Frontend (:3000)
     NEXT_PUBLIC_API_URL=http://localhost:3001 npm --prefix apps/web run dev
     ```

### Địa chỉ dịch vụ & Tài khoản Demo (Local)

| Mục | Địa chỉ / Thông tin | Tài khoản demo (khi `SEED_DEMO_ACCOUNTS=true`) |
|---|---|---|
| Storefront (Khách hàng) | `http://localhost:3000` | `user@brew.vn` / `12345678` |
| Quầy pha chế (Staff) | `http://localhost:3000/staff` | `staff@brew.vn` / `12345678` |
| Quản trị (Admin) | `http://localhost:3000/admin` | `admin@brew.vn` / `12345678` |
| Quản lý thực đơn & kho | `http://localhost:3000/admin/menu` | Dùng tài khoản Admin |
| API & Swagger Docs | `http://localhost:3001/api-docs` | Health check: `http://localhost:3001/health` |

---

## Bảng điều khiển `run.bat` (Windows)

Chạy tương tác bằng cách nhấp đúp [`run.bat`](run.bat) hoặc gọi trực tiếp qua CLI:

| Nhóm | Menu | Lệnh CLI | Mô tả |
|---|---|---|---|
| **Full Stack (Docker)** | `1` | `run.bat up` | Build & bật toàn bộ `db` + `api` + `web`, tự migrate/seed và mở trình duyệt |
| | `2` | `run.bat down` | Dừng sạch Docker stack (giữ nguyên dữ liệu PostgreSQL) |
| | `3` | `run.bat status` | Xem trạng thái container và port đang mở |
| **Backend (`apps/api`)** | `4` | `run.bat be` | Chỉ bật DB Docker + chạy NestJS watch mode (`:3001`) |
| | `5` | `run.bat test:be` | Chạy riêng Backend: Lint + Unit + PG Integration + HTTP E2E |
| **Frontend (`apps/web`)** | `6` | `run.bat fe` | Chạy riêng Next.js dev server hot-reload (`:3000`) |
| | `7` | `run.bat test:fe` | Chạy riêng Frontend: ESLint + Next Build + Playwright E2E |
| **CI & Database** | `8` | `run.bat test` | Chạy đủ bộ CI cục bộ (Backend + Frontend + E2E) |
| | `9` | `run.bat db` | Mở phiên `psql` kết nối trực tiếp vào PostgreSQL local |

---

## Biến môi trường

Chỉ commit [`.env.example`](.env.example) và [`docs/production.env.example`](docs/production.env.example); **tuyệt đối không commit** `.env` chứa secret thật.

| Biến | Mô tả | Giá trị local mẫu |
|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Thông tin khởi tạo PostgreSQL | Xem `.env.example` |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL đồng bộ với thông tin trên | `postgresql://brewlite:...@db:5432/brewlite` |
| `JWT_SECRET` | Khóa ký JWT (tối thiểu 32 bytes UTF-8, sinh ngẫu nhiên ở prod) | Chuỗi riêng ≥ 32 bytes |
| `JWT_EXPIRES_IN` | Thời hạn JWT | `1d` |
| `CORS_ORIGIN` | Danh sách origin được phép gọi API (phân tách dấu phẩy) | `http://localhost:3000` |
| `NEXT_PUBLIC_API_URL` | URL API cho trình duyệt (`http://localhost:3001` ở local, `/api` khi đi qua Caddy) | `http://localhost:3001` |
| `MOCK_PAYMENT_RESULT` / `MOCK_PAYMENT_TIMEOUT` | Điều khiển hành vi cổng thanh toán mô phỏng (`success`/`failure`, `true`/`false`) | `success` / `false` |
| `SEED_DEMO_ACCOUNTS` | Bật `true` để tạo 3 tài khoản demo; đặt `false` ở môi trường production nghiêm ngặt | `true` (local) |

---

## API Endpoints chính

Tài liệu OpenAPI tương tác được phục vụ tại `/api-docs`.

| Nhóm | Method | Endpoint | Mô tả | Xác thực |
|---|---|---|---|---|
| **Catalog** | `GET` | `/products`, `/products/:id`, `/products/images/:id` | Danh sách, chi tiết đồ uống & phục vụ ảnh đã tải lên | Public |
| | `GET` | `/pricing/options` | Danh sách size/topping và phụ thu | Public |
| **Auth & Profile** | `POST` | `/auth/register`, `/auth/login` | Đăng ký & đăng nhập cấp JWT | Public |
| | `GET`, `PATCH` | `/auth/me` | Đọc & tự cập nhật họ tên / email (xoay vòng JWT khi đổi email) | JWT |
| | `PATCH` | `/auth/me/password` | Tự đổi mật khẩu bằng mật khẩu hiện tại (thu hồi token cũ) | JWT |
| **Đơn & Thanh toán** | `POST`, `GET` | `/orders`, `/orders/me`, `/orders/:id` | Tạo đơn (`Idempotency-Key`), xem lịch sử & chi tiết | JWT |
| | `DELETE` | `/orders/:id` | Hủy đơn chưa thanh toán hoặc thanh toán thất bại | JWT |
| | `POST`, `GET` | `/payments`, `/payments/:id` | Thanh toán mô phỏng (`Idempotency-Key`) & polling trạng thái | JWT |
| **Vận hành quầy** | `GET`, `PATCH` | `/staff/orders`, `/staff/orders/:id/status` | Xem hàng đợi & chuyển trạng thái pha chế / sẵn sàng / đã giao | Staff / Admin |
| **Quản trị** | `GET` | `/admin/overview` | Thống kê doanh thu, hàng đợi, tồn kho, tài khoản | Admin |
| | `GET`, `POST`, `PUT` | `/admin/users`, `/admin/users/:id` | Danh sách, tạo mới, cập nhật vai trò/trạng thái/mật khẩu | Admin |
| | `GET`, `POST`, `PATCH` | `/admin/products`, `/admin/products/:id`, `POST /admin/products/images` | Danh sách món kèm kho, thêm/sửa món, nhập kho & tải ảnh sản phẩm từ máy (JPG/PNG/WebP ≤ 2 MB) | Admin |
| **Hệ thống** | `GET` | `/health` | Kiểm tra trạng thái API & kết nối PostgreSQL | Public |

**Khởi tạo tài khoản Admin đầu tiên khi tắt `SEED_DEMO_ACCOUNTS`:**

```bash
docker compose exec \
  -e BOOTSTRAP_ADMIN_NAME="Admin" \
  -e BOOTSTRAP_ADMIN_EMAIL="admin@domain.com" \
  -e BOOTSTRAP_ADMIN_PASSWORD="<mat-khau-manh>" \
  api npm run accounts:bootstrap
```

---

## Kiểm thử & Chất lượng mã nguồn

| Lớp kiểm thử | Công cụ | Phạm vi đã xác minh |
|---|---|---|
| **Backend Lint & Type-Check** | `oxlint --type-aware` | 0 warnings, 0 errors (112 files) |
| **Backend Unit Tests** | Jest | 34 suites · 152 tests pass |
| **Backend PG Integration & HTTP E2E** | Jest + Supertest + PostgreSQL cô lập | Giữ chỗ tồn kho, transaction, idempotency, RBAC & luồng auth/order/payment |
| **Frontend Lint & Build** | ESLint + Next.js Production Build | 0 errors · prerender đầy đủ 6 routes |
| **Browser E2E** | Playwright (Chromium) | 9/9 specs pass (Storefront checkout, Staff queue, Admin catalog/users, Self-service profile/password) |

**Chạy kiểm thử cục bộ:**

```powershell
# Windows (khuyến nghị)
.\run.bat test:be     # Lint + Unit + PG Integration + HTTP E2E
.\run.bat test:fe     # ESLint + Next Build + Playwright E2E
.\run.bat test        # Toàn bộ 6 chặng CI
```

Chi tiết lệnh cross-platform và chiến lược kiểm thử xem tại [`tests/README.md`](tests/README.md) và [`docs/traceability-matrix.md`](docs/traceability-matrix.md).

---

## Triển khai Production & Rollback

### 1. Triển khai trên Ubuntu Server 24.04 LTS (Docker Compose + Caddy + Cloudflare Tunnel)

Kiến trúc single-origin: Caddy lắng nghe `:80/:443`, định tuyến `/` → `web:3000` và `/api/*` → `api:3001`; PostgreSQL nằm hoàn toàn trong mạng nội bộ `internal: true`. Hỗ trợ mở HTTPS công khai tức thì qua Cloudflare Tunnel khi chạy trên máy ảo cục bộ hoặc bật Let's Encrypt tự động khi có domain thật.

```bash
git clone https://github.com/NguUyeenx/brewlite-demo.git /opt/brewlite
cd /opt/brewlite

# Tạo .env với mật khẩu và JWT secret ngẫu nhiên
PG_PASS=$(openssl rand -hex 24)
JWT_SEC=$(openssl rand -hex 32)
cp docs/production.env.example .env
sed -i "s|replace-with-openssl-rand-hex-24|${PG_PASS}|g" .env
sed -i "s|replace-with-openssl-rand-hex-32-min-32-bytes|${JWT_SEC}|g" .env
chmod 600 .env

# Build images, backup pg_dump, migrate, seed, bật stack + Cloudflare Tunnel
bash scripts/deploy-production.sh --tunnel

# Xem URL HTTPS công khai (https://*.trycloudflare.com)
docker compose -f docker-compose.prod.yml --profile tunnel logs -f tunnel

# Rollback về bản phát hành trước khi cần
bash scripts/rollback-production.sh
```

### 2. Cloud CI/CD (GitHub Actions → Render + Vercel)

- **CI (`.github/workflows/ci.yml`)**: tự động chạy Lint, Unit, PostgreSQL Integration, HTTP E2E, Build và Playwright Chromium E2E trên mọi Pull Request.
- **CD (`.github/workflows/cd.yml`)**: deploy Backend lên Render, Frontend lên Vercel và thực hiện smoke check / rollback.
- Runbook chi tiết cấu hình môi trường, domain, backup/restore và rollback xem tại [`docs/deployment.md`](docs/deployment.md) và [`docs/release-notes.md`](docs/release-notes.md).

---

## Tài liệu kỹ thuật & Quy trình nhóm

### Danh mục tài liệu

| Tài liệu | Đường dẫn |
|---|---|
| Bối cảnh, stakeholder & phạm vi | [`docs/requirements/context-and-scope.md`](docs/requirements/context-and-scope.md) |
| Đặc tả yêu cầu phần mềm (SRS) | [`docs/requirements/srs.md`](docs/requirements/srs.md) |
| Đặc tả chi tiết Use Case đặt món & thanh toán (UC-05) | [`docs/requirements/uc-checkout-spec.md`](docs/requirements/uc-checkout-spec.md) |
| Sơ đồ UML (Use Case, Activity, Sequence, Class, Deployment) | [`docs/diagrams/README.md`](docs/diagrams/README.md) |
| Tổng quan kiến trúc & Quyết định kiến trúc (ADR 001–006) | [`docs/architecture/overview.md`](docs/architecture/overview.md) |
| Ma trận truy vết (FR/NFR → UC → Code → Test) | [`docs/traceability-matrix.md`](docs/traceability-matrix.md) |
| Hướng dẫn triển khai & Rollback | [`docs/deployment.md`](docs/deployment.md) |
| Ghi chú phát hành & Retrospective | [`docs/release-notes.md`](docs/release-notes.md) · [`docs/sprint-retrospective.md`](docs/sprint-retrospective.md) |

### Quy ước làm việc nhóm

- **Phân nhánh**: `main` là nhánh ổn định; tách nhánh mới từ `main` theo chuẩn `feature/<ten-tinh-nang>`, `fix/<mo-ta>`, `hotfix/<mo-ta>`.
- **Commit**: tuân thủ **Conventional Commits** (`feat(api): ...`, `fix(web): ...`, `docs: ...`, `test: ...`, `refactor: ...`).
- **Pull Request**: chạy kiểm thử cục bộ xanh (`run.bat test:be` / `run.bat test:fe`) và có review trước khi merge.

---

## Nhóm thực hiện

| STT | Thành viên | Vai trò phụ trách |
|---|---|---|
| TV1 | Nguyễn Minh Triết | Requirements Owner |
| TV2 | Nguyễn Tiến Anh | Modeling Owner |
| TV3 | Bùi Hải Dương | Architecture Owner |
| TV4 | Nguyễn Trọng Nguyễn | Frontend Owner |
| TV5 | Tất Hòa Tường | Backend Owner |
| TV6 | Vũ Tiến Thịnh | DevOps & Quality Owner |

---

## Minh chứng (Evidence)

<details>
<summary>Mở xem ảnh chụp màn hình & video demo checkout</summary>

### Giao diện thực đơn (Storefront)
![Menu UI](docs/evidence/menu-ui.png)

### Tài liệu API (Swagger OpenAPI)
![Swagger](docs/evidence/swagger.png)

### Kiểm tra sức khỏe hệ thống (`/health`)
![Health](docs/evidence/Health.png)

### Video demo luồng đặt đơn & thanh toán
[Xem / tải video checkout end-to-end (WebM)](docs/evidence/brewlite-checkout-demo.webm)

</details>
