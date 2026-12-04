@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"

rem Ensure Docker Desktop CLI is on PATH when installed in user AppData.
if exist "%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe" (
  set "PATH=%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin;%PATH%"
)

rem Clear local proxy env vars inside this session so Playwright and Docker BuildKit connect cleanly.
set "http_proxy="
set "https_proxy="
set "HTTP_PROXY="
set "HTTPS_PROXY="
set "SSL_CERT_FILE="

set "INTERACTIVE=0"
set "ACTION=%~1"
if "%ACTION%"=="" (
  set "INTERACTIVE=1"
  goto :menu
)

if /i "%ACTION%"=="up" goto :do_up
if /i "%ACTION%"=="start" goto :do_up
if /i "%ACTION%"=="down" goto :do_down
if /i "%ACTION%"=="stop" goto :do_down
if /i "%ACTION%"=="status" goto :do_status
if /i "%ACTION%"=="be" goto :do_be_dev
if /i "%ACTION%"=="api" goto :do_be_dev
if /i "%ACTION%"=="test:be" goto :do_test_be
if /i "%ACTION%"=="fe" goto :do_fe_dev
if /i "%ACTION%"=="web" goto :do_fe_dev
if /i "%ACTION%"=="test:fe" goto :do_test_fe
if /i "%ACTION%"=="test" goto :do_test_full
if /i "%ACTION%"=="all" goto :do_test_full
if /i "%ACTION%"=="quick" goto :do_test_quick
if /i "%ACTION%"=="db" goto :do_db_shell
goto :usage

:menu
echo.
echo ============================================================
echo   BrewLite - Monorepo Runner (Frontend / Backend / Docker)
echo ============================================================
echo   [FULL STACK - Docker]
echo     [1] Start Full Stack (db + api + web) ^& open browser
echo     [2] Stop Full Stack (docker compose down)
echo     [3] Container status (docker compose ps)
echo.
echo   [BACKEND - apps/api (NestJS + PostgreSQL)]
echo     [4] Run Backend Dev (Docker db + migrate + seed + watch)
echo     [5] Test Backend (Lint + Unit + PG Integration + HTTP E2E)
echo.
echo   [FRONTEND - apps/web (Next.js)]
echo     [6] Run Frontend Dev (Next.js hot-reload on :3000)
echo     [7] Test Frontend (Lint + Build + Playwright E2E)
echo.
echo   [CI ^& DATABASE]
echo     [8] Run FULL CI Suite (Backend + Frontend, all 6 stages)
echo     [9] Open PostgreSQL shell (psql)
echo     [0] Exit
echo ============================================================
set "CHOICE="
set /p "CHOICE=Select option [0-9]: "
if "%CHOICE%"=="1" goto :do_up
if "%CHOICE%"=="2" goto :do_down
if "%CHOICE%"=="3" goto :do_status
if "%CHOICE%"=="4" goto :do_be_dev
if "%CHOICE%"=="5" goto :do_test_be
if "%CHOICE%"=="6" goto :do_fe_dev
if "%CHOICE%"=="7" goto :do_test_fe
if "%CHOICE%"=="8" goto :do_test_full
if "%CHOICE%"=="9" goto :do_db_shell
if "%CHOICE%"=="0" exit /b 0
echo Invalid option: %CHOICE%
goto :menu

:ensure_env
if not exist ".env" (
  if exist ".env.example" (
    copy /y ".env.example" ".env" >nul
    echo [env] Created .env from .env.example
  ) else (
    echo [ERROR] Missing .env and .env.example
    exit /b 1
  )
)
set "PG_USER=brewlite"
set "PG_PASS=local-only-change-this-password"
set "PG_DB=brewlite"
set "PG_PORT=5432"
set "JWT_SEC=replace-with-at-least-32-random-utf8-bytes"
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
  set "K=%%A"
  if not "!K:~0,1!"=="#" (
    if /i "%%A"=="POSTGRES_USER" set "PG_USER=%%B"
    if /i "%%A"=="POSTGRES_PASSWORD" set "PG_PASS=%%B"
    if /i "%%A"=="POSTGRES_DB" set "PG_DB=%%B"
    if /i "%%A"=="POSTGRES_HOST_PORT" set "PG_PORT=%%B"
    if /i "%%A"=="JWT_SECRET" set "JWT_SEC=%%B"
  )
)
exit /b 0

:ensure_docker
where docker >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Docker CLI not found on PATH.
  exit /b 1
)
docker info >nul 2>&1
if not errorlevel 1 exit /b 0

echo [docker] Engine not running. Launching Docker Desktop...
if exist "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe" (
  start "" explorer.exe "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe"
) else if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" (
  start "" explorer.exe "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
) else (
  echo [ERROR] Docker Desktop executable not found. Start Docker Desktop manually.
  exit /b 1
)

for /l %%I in (1,1,30) do (
  timeout /t 2 /nobreak >nul
  docker info >nul 2>&1
  if not errorlevel 1 (
    echo [docker] Engine ready.
    exit /b 0
  )
)
echo [ERROR] Docker Engine did not become ready within 60 seconds.
exit /b 1

:do_up
call :ensure_env || goto :fail
call :ensure_docker || goto :fail
echo.
echo [docker] Building and starting db + api + web...
docker compose up --build -d --wait
if errorlevel 1 goto :fail
echo.
docker compose ps --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"
echo.
echo ============================================================
echo   Storefront : http://localhost:3000
echo   Staff      : http://localhost:3000/staff   (staff@brew.vn / 12345678)
echo   Admin      : http://localhost:3000/admin   (admin@brew.vn / 12345678)
echo   Customer   : http://localhost:3000         (user@brew.vn  / 12345678)
echo   API Health : http://localhost:3001/health
echo ============================================================
start "" "http://localhost:3000"
goto :success

:do_down
call :ensure_docker || goto :fail
docker compose down
if errorlevel 1 goto :fail
echo [docker] Stack stopped.
goto :success

:do_status
call :ensure_docker || goto :fail
docker compose ps --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"
goto :success

:do_be_dev
call :ensure_env || goto :fail
call :ensure_docker || goto :fail
echo.
echo [backend] Starting PostgreSQL in Docker...
docker compose up -d --wait db
if errorlevel 1 goto :fail
set "DATABASE_URL=postgresql://!PG_USER!:!PG_PASS!@127.0.0.1:!PG_PORT!/!PG_DB!"
set "JWT_SECRET=!JWT_SEC!"
set "SEED_DEMO_ACCOUNTS=true"
echo [backend] Running migrations and demo seed...
call npm --prefix apps\api run migration:run
if errorlevel 1 goto :fail
call npm --prefix apps\api run seed
if errorlevel 1 goto :fail
echo [backend] Starting NestJS watch server on http://localhost:3001 (Swagger: /api-docs)...
call npm --prefix apps\api run start:dev
if errorlevel 1 goto :fail
goto :success

:do_test_be
call :ensure_env || goto :fail
call :ensure_docker || goto :fail
echo.
echo === [BE 1/4] API Lint ===
call npm --prefix apps\api run lint
if errorlevel 1 goto :fail

echo.
echo === [BE 2/4] API Unit Tests ===
set "TEST_DATABASE_URL="
call npm --prefix apps\api run test -- --runInBand
if errorlevel 1 goto :fail

echo.
echo === [BE 3/4] Ensure Docker PostgreSQL ^& brewlite_test DB ===
docker compose up -d --wait db
if errorlevel 1 goto :fail
docker compose exec -T db sh -c "psql -U \"$POSTGRES_USER\" -d postgres -tc \"SELECT 1 FROM pg_database WHERE datname = 'brewlite_test'\" | grep -q 1 || createdb -U \"$POSTGRES_USER\" brewlite_test"
if errorlevel 1 goto :fail

set "TEST_DATABASE_URL=postgresql://!PG_USER!:!PG_PASS!@127.0.0.1:!PG_PORT!/brewlite_test"
echo.
echo === [BE 4/4] API PG Integration ^& HTTP E2E ===
call npm --prefix apps\api run test:integration
if errorlevel 1 goto :fail
call npm --prefix apps\api run test:e2e
if errorlevel 1 goto :fail

echo.
echo [PASS] Backend test suite passed (4/4 stages).
goto :success

:do_fe_dev
set "NEXT_PUBLIC_API_URL=http://localhost:3001"
echo.
echo [frontend] Starting Next.js dev server on http://localhost:3000 (API: !NEXT_PUBLIC_API_URL!)...
call npm --prefix apps\web run dev
if errorlevel 1 goto :fail
goto :success

:do_test_fe
echo.
echo === [FE 1/3] Web Lint ===
call npm --prefix apps\web run lint
if errorlevel 1 goto :fail

echo.
echo === [FE 2/3] Web Production Build ===
set "NEXT_PUBLIC_API_URL=http://127.0.0.1:4174"
call npm --prefix apps\web run build
if errorlevel 1 goto :fail

echo.
echo === [FE 3/3] Web Playwright E2E ===
call npm --prefix apps\web run test:e2e
if errorlevel 1 goto :fail

echo.
echo [PASS] Frontend test suite passed (3/3 stages).
goto :success

:do_test_quick
echo.
echo === [1/4] API Lint ===
call npm --prefix apps\api run lint
if errorlevel 1 goto :fail

echo.
echo === [2/4] Web Lint ===
call npm --prefix apps\web run lint
if errorlevel 1 goto :fail

echo.
echo === [3/4] API Unit Tests ===
set "TEST_DATABASE_URL="
call npm --prefix apps\api run test -- --runInBand
if errorlevel 1 goto :fail

echo.
echo === [4/4] Web Playwright E2E ===
call npm --prefix apps\web run test:e2e
if errorlevel 1 goto :fail

echo.
echo [PASS] Quick test suite passed (4/4 stages).
goto :success

:do_test_full
call :ensure_env || goto :fail
call :ensure_docker || goto :fail

echo.
echo === [1/6] API Lint ===
call npm --prefix apps\api run lint
if errorlevel 1 goto :fail

echo.
echo === [2/6] Web Lint ===
call npm --prefix apps\web run lint
if errorlevel 1 goto :fail

echo.
echo === [3/6] API Unit Tests ===
set "TEST_DATABASE_URL="
call npm --prefix apps\api run test -- --runInBand
if errorlevel 1 goto :fail

echo.
echo === [4/6] Ensure Docker PostgreSQL ^& brewlite_test DB ===
docker compose up -d --wait db
if errorlevel 1 goto :fail
docker compose exec -T db sh -c "psql -U \"$POSTGRES_USER\" -d postgres -tc \"SELECT 1 FROM pg_database WHERE datname = 'brewlite_test'\" | grep -q 1 || createdb -U \"$POSTGRES_USER\" brewlite_test"
if errorlevel 1 goto :fail

set "TEST_DATABASE_URL=postgresql://!PG_USER!:!PG_PASS!@127.0.0.1:!PG_PORT!/brewlite_test"
echo [db] Using Docker PostgreSQL at 127.0.0.1:!PG_PORT!/brewlite_test

echo.
echo === [5/6] API PostgreSQL Integration ^& HTTP E2E ===
call npm --prefix apps\api run test:integration
if errorlevel 1 goto :fail
call npm --prefix apps\api run test:e2e
if errorlevel 1 goto :fail

echo.
echo === [6/6] Web Playwright E2E ===
call npm --prefix apps\web run test:e2e
if errorlevel 1 goto :fail

echo.
echo [PASS] Full CI suite passed (6/6 stages).
goto :success

:do_db_shell
call :ensure_env || goto :fail
call :ensure_docker || goto :fail
docker compose up -d --wait db
if errorlevel 1 goto :fail
docker compose exec db psql -U !PG_USER! -d !PG_DB!
goto :success

:usage
echo Usage: run.bat [up^|down^|status^|be^|test:be^|fe^|test:fe^|test^|quick^|db]
echo   up       Build and start Docker stack (db + api + web) and open browser
echo   down     Stop Docker Compose stack
echo   status   Show Docker container status
echo   be       Start Backend dev (Docker db + migrate + seed + NestJS watch)
echo   test:be  Run Backend tests (Lint + Unit + PG Integration + HTTP E2E)
echo   fe       Start Frontend dev (Next.js hot-reload on :3000)
echo   test:fe  Run Frontend tests (Lint + Build + Playwright E2E)
echo   test     Run FULL CI suite (Backend + Frontend, 6 stages)
echo   quick    Run fast suite without DB (API/Web Lint + Unit + Playwright E2E)
echo   db       Open interactive PostgreSQL psql shell
exit /b 2

:fail
echo.
echo [FAIL] Command failed with exit code %errorlevel%.
if "%INTERACTIVE%"=="1" pause
exit /b 1

:success
if "%INTERACTIVE%"=="1" pause
exit /b 0
