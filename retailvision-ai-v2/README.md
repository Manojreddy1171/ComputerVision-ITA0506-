# RetailVision AI (v2) — Intelligent Retail Shelf Monitoring, Product Availability Detection & Revenue Loss Estimation System

> **Computer Vision Capstone Project — ITA 0506**  
> Production-oriented full-stack platform uniting YOLOv8 + OpenCV shelf vision with demand-aware financial revenue risk analytics.

---

## 1. Project Overview

**RetailVision AI** transforms retail beverage shelf photographs into actionable operational and financial intelligence. Instead of stopping at bounding boxes and raw object counts, the platform links detected visible shelf inventory directly to configurable pricing, historical or assumed hourly demand rates, and expected restocking windows to quantify **estimated revenue at risk** and prioritize store replenishment.

### Five Core Academic Project Modules
1. **Module 1 — Intelligent Shelf Image Acquisition & Preprocessing (`backend/app/services/preprocessing.py`):**
   - Drag-and-drop upload (`JPG`, `JPEG`, `PNG`, `WEBP`), browser camera capture, and pre-loaded sample shelf images.
   - Format, byte-size (`<= 15 MB`), and minimum-dimension validation (`>= 120×120px`).
   - Proportional `cv2.INTER_AREA` resizing (max `1280×1280px`), $3\times 3$ Gaussian noise reduction, and LAB-space CLAHE contrast equalization.
   - Brightness (mean grayscale) and sharpness (Laplacian variance) quality scoring with automated warnings.
2. **Module 2 — AI-Based Product Detection, Recognition & Counting (`backend/app/services/detection.py`):**
   - Cached Ultralytics YOLOv8 model (`models/best.pt`) detecting `Coke`, `Pepsi`, and `Sprite`, with transparent `yolov8n.pt` COCO fallback mode (`demo` mode never fabricates brand-level inventory or revenue).
   - Geometric aspect-ratio and frame-area guards, neutral-background filtering, class-agnostic NMS, IoU/IoMin enclosing-box suppression, union-coverage deduplication, and configurable HSV chromatic brand verification.
3. **Module 3 — Intelligent Shelf Condition & Product Availability Analysis (`backend/app/services/stock_analysis.py`):**
   - Compares visible shelf detections against expected product classes (`Available >= 5`, `Low Stock 1–4`, `Out of Stock = 0`, `Verification Required` when image quality or detection evidence is unreliable).
   - Computes availability percentages, shortages, restock quantities, and clearly scopes counts to visible front-facing shelf stock rather than warehouse inventory.
4. **Module 4 — Intelligent Revenue Loss Estimation & Financial Risk Analysis (`backend/app/services/revenue_analysis.py`):**
   - Connects detected visible shelf quantities to selling price, optional cost price, historical sales rate (auto-derived when $\ge 3$ records exist) or manual demand assumptions, and restocking duration ($1$–$48$ hours).
   - Ranks financial restocking priority and computes low/medium/high/critical risk tiers with INR (`₹`) formatting by default.
5. **Module 5 — Intelligent Retail Monitoring & Business Analytics Dashboard (`backend/app/api/routes_analytics.py`, `frontend/src/pages/`):**
   - Executive KPIs, availability vs. target charts, revenue-risk charts, historical trend lines, prioritized restocking workflows, and downloadable CSV/PDF inspection reports.

---

## 2. Key Innovations
* **Vision-to-Finance Linkage:** Every shelf inspection snapshots product prices, demand rates, and restock durations at inspection time so historical financial audits remain reproducible.
* **Multi-Stage Bounding Box Deduplication:** Combines class-agnostic NMS with IoMin enclosing-box suppression and HSV color presence checks to prevent multi-can boxes and background aisles from inflating shelf counts.
* **Reliability Guardrails:** Automatically routes blurry/dark/COCO-fallback scans to `Verification Required` instead of generating false stockout alerts or fabricated revenue losses.

---

## 3. System Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                     React 19 + TypeScript + Vite SPA                    │
│  Dashboard · Shelf Scanner · Products · Stock · Revenue · History · PDF │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ HTTP / REST JSON + Multipart (/api)
┌───────────────────────────────────▼─────────────────────────────────────┐
│                          FastAPI Backend (:8000)                        │
│  Auth (JWT+scrypt) · Products · Inspections · Analytics · Reports       │
├─────────────────────────────────────────────────────────────────────────┤
│  Services Layer:                                                        │
│   ├─ Module 1: preprocessing.py (Validation, Resize, Blur, CLAHE, QA)   │
│   ├─ Module 2: detection.py (YOLOv8 best.pt, IoMin/IoU NMS, HSV Refine) │
│   ├─ Module 3: stock_analysis.py (Thresholds & Verification Guard)      │
│   ├─ Module 4: revenue_analysis.py (Demand, Unmet, Risk Ranking)        │
│   └─ Reports:  reporting.py (CSV & ReportLab PDF w/ Embedded Images)    │
└───────────────┬─────────────────────────────────────────┬───────────────┘
                │                                         │
┌───────────────▼───────────────┐         ┌───────────────▼───────────────┐
│   SQLAlchemy + Alembic DB     │         │    Local / Volume Storage     │
│  SQLite (default) / Postgres  │         │  uploads/ annotated/ models/  │
└───────────────────────────────┘         └───────────────────────────────┘
```

---

## 4. Database ER Diagram

```mermaid
erDiagram
    PRODUCTS ||--o{ PRODUCT_DETECTIONS : "matched_to"
    PRODUCTS ||--o{ STOCK_ANALYSIS_RESULTS : "evaluated_in"
    PRODUCTS ||--o{ SALES_HISTORY : "records_sales"
    PRODUCTS ||--o{ REVENUE_ESTIMATES : "priced_for"
    PRODUCTS ||--o{ RESTOCKING_TASKS : "assigned_to"
    SHELF_INSPECTIONS ||--o{ PRODUCT_DETECTIONS : "contains"
    SHELF_INSPECTIONS ||--o{ STOCK_ANALYSIS_RESULTS : "produces"
    SHELF_INSPECTIONS ||--o{ REVENUE_ESTIMATES : "estimates"
    SHELF_INSPECTIONS ||--o{ RESTOCKING_TASKS : "triggers"
    SHELF_INSPECTIONS ||--o{ ALERTS : "raises"
```

Tables implemented in `backend/app/models/entities.py`:
`users`, `products`, `shelf_inspections`, `product_detections`, `stock_analysis_results`, `sales_history`, `revenue_estimates`, `restocking_tasks`, `alerts`, and `app_settings`.

---

## 5. Revenue Estimation Formulas

$$\text{Expected Demand} = \text{Average Hourly Sales Rate} \times \text{Expected Restocking Duration (hrs)}$$

$$\text{Unmet Demand} = \max\left(0,\; \text{Expected Demand} - \text{Available Shelf Quantity}\right)$$

$$\text{Potential Revenue Loss} = \text{Unmet Demand} \times \text{Product Selling Price}$$

$$\text{Potential Profit Loss} = \text{Unmet Demand} \times (\text{Selling Price} - \text{Cost Price})$$

*Note: All monetary values represent **estimated revenue at risk** based on visible shelf counts and demand assumptions, not actual recorded accounting loss.*

---

## 6. YOLO Model & Dataset Details (Verified)
* **Model Weights:** `models/best.pt` (YOLOv8n, 3 custom classes: `0: Coke`, `1: Pepsi`, `2: Sprite`).
* **Dataset Configuration:** `data/dataset.yaml` — `18` train, `6` val, and `4` test labeled images, plus `12` sample shelf images in `samples/`.
* **Recorded Training Run (`runs/detect/runs/detect/retail_shelf/results.csv`):** Logged **3 epochs** reaching `mAP@0.50 = 0.50715`, `mAP@0.50:0.95 = 0.41801`, `Precision = 0.38287`, and `Recall = 0.80952` at epoch 3 (retraining scripts for 50 epochs remain preserved in the original `retail-shelf-monitoring/` project).

---

## 7. API Endpoints Summary

Interactive OpenAPI documentation is available at `http://localhost:8000/docs`.

| Method | Endpoint | Purpose | Auth |
| :--- | :--- | :--- | :---: |
| `GET` | `/api/health` | Service health & active YOLO model mode | Public |
| `POST` | `/api/auth/login` | Admin JWT login | Public |
| `GET` | `/api/auth/me` | Current authenticated admin profile | Admin |
| `POST` | `/api/inspections/analyze` | Run full Modules 1–4 pipeline & persist | Public |
| `GET` | `/api/inspections` | Paginated inspection history & filters | Public |
| `GET` | `/api/inspections/{id}` | Detailed inspection payload | Public |
| `DELETE` | `/api/inspections/{id}` | Delete stored inspection | Admin |
| `GET` | `/api/products` | List & search catalog products | Public |
| `POST` / `PUT` / `DELETE` | `/api/products` | Add, update, or archive/delete product | Admin |
| `GET` | `/api/dashboard/summary` | Dynamic KPIs, breakdown, alerts, tasks | Public |
| `GET` | `/api/dashboard/trends` | Time-series availability & risk trend | Public |
| `GET` | `/api/inventory/status` | Latest confirmed shelf stock table | Public |
| `POST` | `/api/revenue/calculate` | Dynamic revenue & profit risk simulator | Public |
| `GET` | `/api/revenue/history` | Historical revenue risk across scans | Public |
| `POST` | `/api/revenue/scenarios` | 1–48h restocking delay scenario curve | Public |
| `GET` | `/api/recommendations` | Prioritized restocking task queue | Public |
| `PATCH` | `/api/recommendations/{id}` | Update task status (`pending`/`in_progress`/`completed`) | Admin |
| `POST` | `/api/sales/import` | Import historical sales CSV / record | Admin |
| `GET` | `/api/reports/{inspection_id}` | Export inspection report (`?format=pdf\|csv`) | Public |
| `GET` / `PUT` | `/api/settings` | Read or persist system & CV settings | Public / Admin |

---

## 8. Local Installation & Running

### Prerequisites
* Python `3.10+`
* Node.js `20+` and `npm`

### 1. Environment Setup
```bash
cd retailvision-ai-v2
cp .env.example .env
```
Default local admin credentials in `.env.example`: `admin` / `RetailVision@2026`.

### 2. Backend Setup & Migrations
```bash
cd backend
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 3. Frontend Setup & Development Server
```bash
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173` in your browser (Vite proxies `/api` to `http://127.0.0.1:8000`).

### 4. Production Build
```bash
cd frontend
npm run build
```

---

## 9. Docker Deployment

```bash
cd retailvision-ai-v2
docker compose up --build
```
* **Frontend (Nginx SPA):** `http://localhost:3000`
* **Backend (FastAPI):** `http://localhost:8000` (Swagger UI at `/docs`)
* To switch from SQLite to PostgreSQL in production, set `DATABASE_URL=postgresql+psycopg://user:password@host:5432/retailvision` in `.env`.

---

## 10. Automated Testing & Sample Workflow

### Run Backend Tests
```bash
cd retailvision-ai-v2/backend
pytest -v
```
Covers image validation, preprocessing quality checks, IoU/IoMin duplicate suppression, HSV brand refinement, stock classification (`Available`, `Low Stock`, `Out of Stock`, `Verification Required`), revenue calculations across all edge cases (zero stock, full stock, zero demand, zero duration, unreliable detections, invalid inputs), product CRUD, auth protection, full sample inspection persistence, and CSV/PDF report exports.

### Run Frontend Checks
```bash
cd retailvision-ai-v2/frontend
npm run build
npm run lint
```

### Typical End-to-End Sample Workflow
1. Open **Shelf Scanner**, select `shelf_all_brands_stocked.jpg` (or upload a shelf photo), keep default `0.25` confidence, and click **Run Shelf Inspection**.
2. Inspect bounding boxes, brightness/sharpness quality metrics, stock conditions, and estimated revenue risk.
3. Open **Dashboard** and **Revenue Analytics** to test the `1–48h` restocking delay slider and what-if scenario curve.
4. Sign in as Admin (`admin` / `RetailVision@2026`) to manage products, import sales CSVs, update restocking tasks, or adjust thresholds in **Settings**.
5. Download audit-ready **PDF** or **CSV** reports from **Reports** or **Inspection History**.

---

## 11. Known Limitations & Planned Enhancements

### Implemented Functionality vs. Planned Enhancements
* **Implemented:** Image quality analysis, OpenCV Blur + CLAHE preprocessing, YOLOv8 custom inference with COCO fallback guard, HSV refinement, IoU/IoMin deduplication, SQLAlchemy persistence + Alembic migrations, JWT admin auth, dynamic revenue simulator & 1–48h scenarios, CSV sales import, restocking task workflow, and PDF/CSV reports.
* **Known Limitations:** Measures front-facing visible shelf items only (not backroom inventory or occluded rear cans); `best.pt` weights are trained on 3 classes (`Coke`, `Pepsi`, `Sprite`) over 3 logged epochs; operates on uploaded/captured stills rather than continuous RTSP streams.
* **Planned Future Enhancements:** Extended 50+ epoch model retraining on expanded multi-store datasets, RTSP IP-camera stream ingestion, planogram slot compliance checking, and automated POS/ERP inventory synchronization.
