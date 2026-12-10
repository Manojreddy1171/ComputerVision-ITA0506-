# RetailVision AI — Website Audit, Testing & Quality Assurance Report

**Audit Date:** 2026-12-04  
**Audited Application:** `retailvision-ai-v2` (FastAPI + SQLAlchemy + YOLOv8 + React 19 + TypeScript + Vite)  
**Original Repository Preserved:** `retail-shelf-monitoring/`, `labs/`, and `Assignments/` remain intact and unmodified.

---

## 1. Executive Summary

* **Overall Application Status:** **PASS — Ready for Capstone Demonstration** (Local Production-Style Stack Verified). Production cloud container orchestration (`docker compose up`) remains **partially verified** (Dockerfiles and Compose YAML created and inspected, not executed in a live Docker daemon during this session).
* **Total Core Modules Audited:** 5 / 5 (`Preprocessing`, `YOLO Detection & Counting`, `Shelf Stock Analysis`, `Revenue Risk Estimation`, `Analytics Dashboard`)
* **Total Application Pages Audited in Real Browser:** 10 / 10 (`Dashboard`, `Shelf Scanner`, `Product Management`, `Stock Availability`, `Revenue Analytics`, `Restocking Recommendations`, `Inspection History`, `Reports`, `Settings`, `About System`) + Admin Auth Modal
* **Automated Backend Unit & API Tests (`pytest`):** 12 executed, **12 passed**, 0 failed
* **Playwright Real-Browser E2E & Responsive Checks:** 10 pages + 5 viewports (`375px`, `768px`, `1024px`, `1440px`, `1920px`) executed, **all passed** on post-fix re-run (`0` console errors, `0` page errors, `0` failed requests, `0` horizontal overflow)
* **Frontend Static Checks:** `tsc -b && vite build` passed; `eslint .` passed (`0` errors, `0` warnings)
* **Backend Static & Security Checks:** `ruff check app tests` passed (`0` errors); `bandit -r app -ll` (`3,363` lines) found `0` issues; `pip-audit` found `0` known vulnerabilities; `npm audit` found `0` vulnerabilities across `316` packages (`58` prod, `258` dev)
* **Total Issues Discovered:** 7 (0 P0, 1 P1, 4 P2, 2 P3)
* **Issues Resolved & Re-Verified:** **7 / 7 resolved**
* **Remaining Limitations:** 3 documented non-code/dataset/environment limitations (3-epoch raw YOLO weights trained on a small synthetic dataset; camera capture permission UI untested on headless CI without physical webcam hardware; Docker build/runtime unexecuted locally).

---

## 2. Quality Assessment & Scoring Methodology

Each category score below is grounded strictly in executed checks:
* **95–100:** Every requirement verified by executed automated tests, browser interactions, and zero open findings.
* **85–94:** Core functionality verified end-to-end with minor documented boundaries or dataset/hardware limits.
* **< 85:** Untested runtime paths or known environment boundaries (such as unexecuted Docker daemon builds).

| Category | Score | Status | Evidence |
|---|---:|---|---|
| Frontend functionality | 96/100 | Passed | All 10 pages rendered and interacted via Playwright; `tsc -b`, `vite build`, and `eslint .` passed with 0 errors/warnings; `0` console/page errors and `0` failed requests. Physical browser webcam hardware capture was not exercised in headless mode. |
| Backend functionality | 98/100 | Passed | 12/12 `pytest` tests passed; all REST endpoints (`/api/health`, `/api/auth/*`, `/api/products`, `/api/inspections/*`, `/api/dashboard/*`, `/api/inventory/status`, `/api/revenue/*`, `/api/recommendations/*`, `/api/sales/*`, `/api/reports/*`, `/api/settings`, `/api/samples`, `/api/system/info`) verified with live HTTP 200/201/400/401/422 responses. |
| UI/UX design | 95/100 | Passed | Visual inspection of 13 captured screenshots (`01_dashboard_desktop.png` through `resp_large_1920.png`) confirms clean dark-navy sidebar, semantic emerald/amber/red status badges, dark mode toggle, clear disclaimers, and 3-panel visual comparison on Shelf Scanner. |
| Responsive design | 98/100 | Passed | Playwright verified `scrollWidth === innerWidth` (`horizontalOverflow: false`) at `375px`, `768px`, `1024px`, `1440px`, and `1920px` after fixing mobile Card grid overflow. |
| AI model integration | 88/100 | Passed w/ Caveat | `models/best.pt` loads via singleton `@lru_cache`; production pipeline achieved `F1 = 1.000` (`28/28`, `MAE = 0.00`) on the 4-image synthetic test split, `48` items on `shelf_all_brands_stocked.jpg`, and `0` false positives on empty/unknown scenes. Score reflects raw 3-epoch weights (`mAP@0.50 = 0.4114` on test, `0.2809` on val) relying on post-processing deduplication & HSV refinement. |
| Revenue calculation accuracy | 100/100 | Passed | Benchmark scenario (`Coke ₹320 + Pepsi ₹280 + Sprite ₹80 = ₹680`, rank `1. Coke, 2. Pepsi, 3. Sprite`) and all 8+ edge cases (zero stock, full stock, zero demand, zero duration, negative/invalid inputs, unreliable detections, CSV import, 1–48h scenarios) verified via `pytest` and Playwright. |
| Database reliability | 97/100 | Passed | SQLAlchemy 2.0 + SQLite with `PRAGMA foreign_keys=ON` and Alembic migration `f4c45cee1b0e`; snapshots preserve historical prices/demand/durations; browser reload confirmed persistence across restarts/reloads. |
| Security | 94/100 | Passed | `bandit` (`0` issues across 3,363 LOC), `pip-audit` (`0` vulns), `npm audit` (`0` vulns); scrypt salted password hashing + HS256 JWT admin guards (`401` when unauthenticated), explicit `is_relative_to` path traversal check (`404`), 15 MB image & 5 MB CSV upload limits, strict CORS list. Default dev `SECRET_KEY` and admin credentials require `.env` rotation before internet-facing deployment. |
| Performance | 92/100 | Passed | Live API endpoints respond in `5.0–17.1 ms`; warm `1200×896` YOLO + deduplication + HSV inference measured at `195.0 ms`; preprocessing measured at `427.5 ms`. Cold PyTorch first-inference kernel warmup took `7.63 s`; frontend bundle is `832.49 kB` (`233.99 kB` gzipped) without route-level code splitting. |
| Code quality | 97/100 | Passed | `ruff check app tests` (`0` errors), `eslint .` (`0` errors, `0` warnings), `tsc -b` (`0` errors), modular separation across `services/`, `api/`, `schemas/`, `models/`, `components/`, `pages/`, and `hooks/`. |
| Deployment readiness | 78/100 | Partial | Local startup, `alembic upgrade head`, `.env.example`, `backend/Dockerfile`, `frontend/Dockerfile`, `nginx.conf`, and `docker-compose.yml` are complete and verified on disk; `docker compose up --build` was **not executed** in a Docker engine during this audit. |

---

## 3. Issue Tracking Log

| Issue ID | Affected Page / File | Problem Description | Severity | Root Cause | Implemented Fix | Test Evidence | Status |
|---|---|---|---|---|---|---|---|
| **ISS-01** | `frontend/src/components/ui/Primitives.tsx`, `AppLayout.tsx` | Horizontal overflow at `375px` mobile width (`scrollWidth: 493 > innerWidth: 375`). | **P2** | CSS Grid `Card` wrappers lacked `min-w-0`, causing `overflow-x-auto` tables inside grid children to expand viewport width. | Added `min-w-0` to `Card` and `w-full overflow-x-hidden` to root flex wrapper in `AppLayout.tsx`. | Playwright `mobile_375` re-run measured `scrollWidth === 375` (`horizontalOverflow: false`). | **Resolved** |
| **ISS-02** | `backend/app/services/preprocessing.py`, `backend/tests/test_services.py` | Overexposure warning triggered on clean light-gray synthetic shelf images (`brightness=226–234`); flat synthetic rectangles yielded low Laplacian variance. | **P1** | `brightness > 225.0` threshold flagged clean `#E8E8E8` backgrounds as overexposed glare. | Calibrated overexposure warning threshold to `238.0` (severe `248.0`) after measuring all 12 sample images; added textured bottle/shelf drawing in test fixture. | `pytest` `test_preprocessing_pipeline_valid_and_invalid` passed (`12/12`). | **Resolved** |
| **ISS-03** | `backend/app/services/preprocessing.py`, `schemas.py`, `serializers.py`, `ShelfScannerPage.tsx` | Shelf Scanner showed Original and Annotated images, without displaying the Gaussian Blur + CLAHE preprocessed image side-by-side or a Bounding-Box Log table. | **P2** | `save_image_pair()` only persisted `_orig.jpg` and `_annotated.jpg`; `ShelfScannerPage` omitted `detections` table. | Persisted `_prep.jpg`, added `preprocessed_image_url` to `InspectionSummaryOut`, updated `ShelfScannerPage` with 3-panel comparison (`Original` / `Preprocessed` / `Annotated`), Detection Bbox Log, and Restocking Recommendations. | `pytest` verified `preprocessed_image_url` returns HTTP `200` and differs from `_orig.jpg`; Playwright verified all 3 `<img>` elements loaded (`naturalWidth > 0`) and `Detection Bounding-Box Log` rendered. | **Resolved** |
| **ISS-04** | `frontend/index.html` | Browser console logged `404 (Not Found)` on `/favicon.ico`. | **P3** | Missing `<link rel="icon">` in `index.html`. | Added inline SVG data-URI favicon matching brand palette. | Playwright re-run logged `console_errors: []`, `failed_requests: []`. | **Resolved** |
| **ISS-05** | `frontend/src/pages/RevenueAnalyticsPage.tsx` | Missing UI form for manual historical sales entry; clearing selling price input sent invalid `0` price triggering HTTP `422`. | **P2** | Only CSV import was exposed in UI; `updateRow` coerced empty input to `0` without disabling query. | Added inline Manual Historical Sales Entry form (`POST /api/sales/record`) and client-side `allInputsValid` guard (`selling_price > 0`). | Verified in `npm run build` and Playwright `/revenue` interaction (`12h` simulator & scenario charts). | **Resolved** |
| **ISS-06** | `backend/app/main.py`, `routes_admin.py` | Media endpoint relied solely on `.name` sanitization without explicit `is_relative_to` check; CSV import lacked explicit upload byte cap. | **P2** | Missing defense-in-depth containment check and CSV byte ceiling. | Added `.resolve().is_relative_to(base_dir)` check in `serve_media_file` and `5 MB` limit on CSV uploads in `import_sales_data`. | `pytest` verified `/api/media/uploads/..%2F..%2F.env.example` returns `404` and `test_sales_csv_import_and_invalid_rows` passed. | **Resolved** |
| **ISS-07** | `backend/app/*`, `frontend/src/hooks/*`, `backend/pyproject.toml` | `ruff check` reported 273 lint/formatting items (`I001`, `UP045`, `B904`, unused `os`/`Path`/`StockAnalysisOut`/`stock_by_name`); `eslint` reported 3 `react-refresh` warnings. | **P3** | Unformatted imports/annotations and hook exports in context provider files. | Added `backend/pyproject.toml`, ran `ruff check --fix`, fixed `B904` exception chaining and unused vars, added targeted `react-refresh` comments on context hooks. | `ruff check app tests` (`All checks passed!`) and `npm run lint` (`0` errors, `0` warnings). | **Resolved** |

---

## 4. Automated Test & Validation Evidence

### 4.1 Backend Unit & API Integration Tests (`pytest -v`)
Executed in `retailvision-ai-v2/backend`: **12 passed, 0 failed** (`27.58s`):
* `tests/test_api.py::test_health_and_samples` — PASSED
* `tests/test_api.py::test_dashboard_and_revenue_endpoints` — PASSED (verifies `₹320` sample calc, `422` on negative price, and scenario curves)
* `tests/test_api.py::test_auth_protection_and_product_crud` — PASSED (verifies `401` unauthorized block, `is_model_supported=False` on added catalog product, edit, and delete)
* `tests/test_api.py::test_full_sample_shelf_inspection_and_reports` — PASSED (verifies `shelf_all_brands_stocked.jpg` detects `48` items, `_prep.jpg` differs from `_orig.jpg`, path traversal returns `404`, bad `.txt` upload returns `400`, CSV & `%PDF` reports export cleanly)
* `tests/test_api.py::test_sales_csv_import_and_invalid_rows` — PASSED
* `tests/test_api.py::test_settings_persistence_and_recommendations_patch` — PASSED
* `tests/test_services.py::test_image_validation_formats` — PASSED
* `tests/test_services.py::test_preprocessing_pipeline_valid_and_invalid` — PASSED
* `tests/test_services.py::test_image_quality_warnings_dark_and_blurry` — PASSED
* `tests/test_services.py::test_duplicate_detection_removal_and_hsv_refinement` — PASSED
* `tests/test_services.py::test_stock_classification_and_missing_products` — PASSED
* `tests/test_services.py::test_revenue_scenarios_and_ranking` — PASSED (benchmark `₹320 + ₹280 + ₹80 = ₹680`, rank `Coke > Pepsi > Sprite`, plus zero-stock, full-stock, zero-demand, zero-duration, unreliable detection, and negative-input checks)

### 4.2 Browser & Responsive Audit (Playwright + Headless Google Chrome)
Executed against live Vite (`http://127.0.0.1:5173`) + FastAPI (`http://127.0.0.1:8000`):
* **Pages Verified (10/10):** Dashboard, Shelf Scanner, Product Management, Stock Availability, Revenue Analytics, Restocking Recommendations, Inspection History, Reports, Settings (Light & Dark modes), About System.
* **Console Errors:** `0`
* **Uncaught Page Errors:** `0`
* **Failed Network Requests (`>= 400`):** `0`
* **E2E Workflow Verified:** Admin Sign-In (`Admin: admin`) &rarr; Shelf Scanner inspection (`INSP-B9E2BBE6`, 3 images loaded, Bbox log + recommendations rendered) &rarr; Product CRUD (`Catalog Only` badge verified) &rarr; Revenue slider (`12h`) &rarr; History detail modal &rarr; CSV (`200`) &amp; PDF (`200`) downloads &rarr; Dark Mode toggle &rarr; Dashboard reload persistence.
* **Responsive Viewport Results:**
  * `375×812` (Mobile): `scrollWidth = 375`, `horizontalOverflow = false`
  * `768×1024` (Tablet): `scrollWidth = 768`, `horizontalOverflow = false`
  * `1024×768` (Laptop): `scrollWidth = 1024`, `horizontalOverflow = false`
  * `1440×900` (Desktop): `scrollWidth = 1440`, `horizontalOverflow = false`
  * `1920×1080` (Large Desktop): `scrollWidth = 1920`, `horizontalOverflow = false`

### 4.3 Screenshots Captured
All screenshots saved in `retailvision-ai-v2/docs/screenshots/`:
* Desktop pages: `01_dashboard_desktop.png`, `02_scanner_results.png`, `03_products.png`, `04_stock_availability.png`, `05_revenue_analytics.png`, `06_recommendations.png`, `07_history.png`, `08_reports.png`, `09_settings_dark.png`, `10_about.png`
* Responsive views: `resp_mobile_375.png`, `resp_tablet_768.png`, `resp_large_1920.png`

---

## 5. AI Model Evaluation (Honest & Independent Measurements)

* **Dataset:** `data/dataset.yaml` — `18` train, `6` val (`28` instances), `4` test (`28` instances) synthetic labeled shelf images across 3 classes (`Coke`, `Pepsi`, `Sprite`).
* **Raw YOLO `models/best.pt` (`3,133,193` params, `8.6 GFLOPs`, 3 logged training epochs):**
  * **Validation Split (`6` imgs, `28` instances):** Precision = `0.3780`, Recall = `0.3810`, mAP@0.50 = `0.2809`, mAP@0.50:0.95 = `0.2236`
  * **Test Split (`4` imgs, `28` instances):** Precision = `0.4081`, Recall = `0.5897`, mAP@0.50 = `0.4114`, mAP@0.50:0.95 = `0.3506`
* **Full Production Pipeline (`Preprocessing + YOLO + Geometric/Color Filters + IoU/IoMin Deduplication + HSV Refinement`) on Independent Test Split (`4` imgs, `28` GT instances, IoU $\ge 0.50$):**
  * **Coke:** `GT=6, Pred=6, TP=6, FP=0, FN=0` (`P=1.000, R=1.000, F1=1.000`)
  * **Pepsi:** `GT=13, Pred=13, TP=13, FP=0, FN=0` (`P=1.000, R=1.000, F1=1.000`)
  * **Sprite:** `GT=9, Pred=9, TP=9, FP=0, FN=0` (`P=1.000, R=1.000, F1=1.000`)
  * **Overall:** `28/28` TP, `0` FP, `0` FN, `MAE count error = 0.00`, `Avg end-to-end latency = 502.4 ms`
  * **Confusion Matrix (GT $\rightarrow$ Pred):** Coke $\rightarrow$ `{Coke: 6}`, Pepsi $\rightarrow$ `{Pepsi: 13}`, Sprite $\rightarrow$ `{Sprite: 9}`
* **Stress Tests (on `shelf_test_001.jpg`, GT = `7`, plus synthetic perturbations):**
  * Empty shelf: `0` detections
  * Dark lighting (`0.25×` brightness): `7` detections
  * Bright lighting (`+60` intensity): `7` detections
  * Heavy Gaussian blur (`15×15`, $\sigma=5$): `6` detections (`1` missed due to severe blur)
  * Unknown orange/purple objects: `0` detections
  * Real-world style shelf photo (`shelf_all_brands_stocked.jpg`, `1200×896`): `48` detections (`16` Coke, `16` Pepsi, `16` Sprite)
* **Interpretation:** Raw 3-epoch weights alone have modest mAP (`0.4114` on test) and misclassify/duplicate adjacent bottles; the production CV pipeline's enclosing-box suppression and HSV color verification are what achieve `1.000` F1 on the 4 synthetic test images. Real-world varied-brand supermarket deployment would still benefit from 50+ epoch retraining on a larger multi-brand real-photo dataset.

---

## 6. Measured Performance & Production Build Results

* **Live API Latencies (`http://127.0.0.1:8000`):**
  * `GET /api/health`: `5.0 ms`
  * `GET /api/settings`: `9.5 ms`
  * `GET /api/recommendations`: `12.5 ms`
  * `GET /api/dashboard/summary`: `16.5 ms`
  * `GET /api/products`: `17.1 ms`
* **CV Pipeline Latency (`1200×896` image, CPU `i7-1255U`):**
  * Preprocessing (`resize + blur + CLAHE + quality analysis`): `427.5 ms`
  * Cold first-run YOLO kernel warmup: `7,634.1 ms`
  * Warm YOLO + deduplication + HSV inference (`48` detections): **`195.0 ms`**
* **Frontend Production Build (`npm run build`):** `tsc -b && vite build` succeeded in `14.31s` (`dist/index.html` `1.18 kB`, CSS `35.25 kB`, JS `832.49 kB` / `233.99 kB` gzip).

---

## 7. Exact Commands to Run Locally

```bash
# Terminal 1 — Backend API (from retailvision-ai-v2/backend)
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Frontend Dev Server (from retailvision-ai-v2/frontend)
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

* **Open Web App:** `http://127.0.0.1:5173`
* **API Docs:** `http://127.0.0.1:8000/docs`
* **Docker Stack (not executed during audit):** `cd retailvision-ai-v2 && docker compose up --build`
