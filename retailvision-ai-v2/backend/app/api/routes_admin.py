import csv
import io
import json
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.core.config import settings
from app.database.init_db import seed_baseline_demo_inspection
from app.database.session import get_db
from app.models.entities import (
    Product,
    RestockingTask,
    SalesHistory,
    Shelf,
    ShelfInspection,
    User,
)
from app.repositories.serializers import serialize_settings, serialize_task
from app.repositories.shelf_queries import build_shelf_detail, build_store_dashboard_summary, get_or_init_settings
from app.schemas.schemas import (
    AppSettingsOut,
    AppSettingsUpdate,
    RestockingTaskOut,
    RestockingTaskPatch,
    SalesRecordCreate,
    SalesRecordOut,
)
from app.services.detection import get_model_metadata
from app.services.reporting import (
    generate_inspection_csv,
    generate_inspection_pdf,
    generate_shelf_report_csv,
    generate_shelf_report_pdf,
    generate_store_summary_csv,
    generate_store_summary_pdf,
)

router = APIRouter(tags=["Operations, Reports & Settings"])


@router.get("/api/recommendations", response_model=list[RestockingTaskOut])
def list_recommendations(
    status_filter: str | None = Query(default=None, alias="status"),
    inspection_id: int | None = Query(default=None),
    shelf_code: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(RestockingTask)
    if inspection_id is not None:
        q = q.filter(RestockingTask.inspection_id == inspection_id)
    if shelf_code and shelf_code != "all":
        q = q.filter(RestockingTask.shelf_code.ilike(shelf_code.strip()))
    if status_filter and status_filter != "all":
        q = q.filter(RestockingTask.status == status_filter)
    tasks = q.order_by(RestockingTask.created_at.desc(), RestockingTask.priority_rank.asc()).limit(150).all()
    return [serialize_task(t) for t in tasks]


@router.patch("/api/recommendations/{task_id}", response_model=RestockingTaskOut)
def update_recommendation_status(
    task_id: int,
    payload: RestockingTaskPatch,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    task = db.query(RestockingTask).filter(RestockingTask.id == task_id).first()
    if task is None:
        raise HTTPException(status_code=404, detail="Restocking task not found.")

    task.status = payload.status
    task.completed_at = datetime.now(UTC) if payload.status == "completed" else None
    db.commit()
    db.refresh(task)
    return serialize_task(task)


@router.get("/api/sales", response_model=list[SalesRecordOut])
def list_sales_history(
    product_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(SalesHistory)
    if product_id is not None:
        q = q.filter(SalesHistory.product_id == product_id)
    records = q.order_by(SalesHistory.recorded_date.desc(), SalesHistory.id.desc()).limit(200).all()
    products = {p.id: p.name for p in db.query(Product).all()}
    return [
        SalesRecordOut(
            id=r.id,
            product_id=r.product_id,
            product_name=products.get(r.product_id, f"Product #{r.product_id}"),
            recorded_date=r.recorded_date,
            units_sold=r.units_sold,
            hours_observed=r.hours_observed,
            derived_hourly_rate=r.derived_hourly_rate,
            source=r.source,
            notes=r.notes,
        )
        for r in records
    ]


@router.post("/api/sales/import")
async def import_sales_data(
    file: UploadFile | None = File(default=None),
    product_id: int | None = Query(default=None),
    units_sold: float | None = Query(default=None),
    hours_observed: float | None = Query(default=8.0),
    notes: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    products_by_name = {p.name.lower(): p for p in db.query(Product).all()}
    products_by_sku = {p.sku.lower(): p for p in db.query(Product).all()}
    products_by_id = {p.id: p for p in db.query(Product).all()}

    inserted = 0
    errors: list[str] = []

    if file is not None:
        raw_bytes = await file.read()
        if len(raw_bytes) > 5 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="CSV file exceeds maximum size of 5 MB.")
        raw_text = raw_bytes.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(raw_text))
        for idx, row in enumerate(reader, start=2):
            norm = {k.strip().lower(): (v.strip() if v else "") for k, v in row.items() if k}
            pname = norm.get("product_name") or norm.get("product") or ""
            psku = norm.get("sku") or ""
            prod = products_by_name.get(pname.lower()) or products_by_sku.get(psku.lower())
            if prod is None:
                errors.append(f"Row {idx}: unknown product '{pname or psku}'.")
                continue
            try:
                u = float(norm.get("units_sold", 0))
                h = float(norm.get("hours_observed", 8))
                if u < 0 or h <= 0:
                    raise ValueError("Invalid units/hours")
                dt_str = norm.get("recorded_date") or norm.get("date")
                dt = datetime.fromisoformat(dt_str) if dt_str else datetime.now(UTC)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=UTC)
            except Exception:
                errors.append(f"Row {idx}: invalid numeric or date values.")
                continue

            db.add(
                SalesHistory(
                    product_id=prod.id,
                    recorded_date=dt,
                    units_sold=u,
                    hours_observed=h,
                    derived_hourly_rate=round(u / h, 3),
                    source="csv_import",
                    notes=norm.get("notes") or "CSV historical sales import",
                )
            )
            inserted += 1
        db.commit()
        return {"inserted": inserted, "errors": errors}

    if product_id is not None and units_sold is not None:
        prod = products_by_id.get(product_id)
        if prod is None:
            raise HTTPException(status_code=404, detail="Product not found.")
        if units_sold < 0 or (hours_observed or 0) <= 0:
            raise HTTPException(status_code=422, detail="Units sold must be >= 0 and hours observed > 0.")
        hrs = float(hours_observed or 8.0)
        rec = SalesHistory(
            product_id=prod.id,
            recorded_date=datetime.now(UTC),
            units_sold=units_sold,
            hours_observed=hrs,
            derived_hourly_rate=round(units_sold / hrs, 3),
            source="manual",
            notes=notes or "Manual sales history entry",
        )
        db.add(rec)
        db.commit()
        return {"inserted": 1, "errors": []}

    raise HTTPException(status_code=400, detail="Provide a CSV file or product_id + units_sold parameters.")


@router.post("/api/sales/record", response_model=SalesRecordOut, status_code=status.HTTP_201_CREATED)
def add_sales_record_json(
    payload: SalesRecordCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    prod = db.query(Product).filter(Product.id == payload.product_id).first()
    if prod is None:
        raise HTTPException(status_code=404, detail="Product not found.")
    dt = payload.recorded_date or datetime.now(UTC)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    rec = SalesHistory(
        product_id=prod.id,
        recorded_date=dt,
        units_sold=payload.units_sold,
        hours_observed=payload.hours_observed,
        derived_hourly_rate=round(payload.units_sold / payload.hours_observed, 3),
        source="manual",
        notes=payload.notes or "Manual sales entry",
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return SalesRecordOut(
        id=rec.id,
        product_id=rec.product_id,
        product_name=prod.name,
        recorded_date=rec.recorded_date,
        units_sold=rec.units_sold,
        hours_observed=rec.hours_observed,
        derived_hourly_rate=rec.derived_hourly_rate,
        source=rec.source,
        notes=rec.notes,
    )


@router.get("/api/reports/store/summary")
def download_store_summary_report(
    format: str = Query(default="pdf", pattern="^(pdf|csv)$"),
    include_demo: bool = Query(default=True),
    db: Session = Depends(get_db),
):
    s = get_or_init_settings(db)
    dashboard = build_store_dashboard_summary(db=db, include_demo=include_demo)
    if format == "csv":
        content = generate_store_summary_csv(dashboard, currency_symbol=s.currency_symbol)
        return Response(
            content=content,
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="RetailVision_Store_Summary.csv"'},
        )
    content = generate_store_summary_pdf(dashboard, currency_symbol=s.currency_symbol)
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="RetailVision_Store_Summary.pdf"'},
    )


@router.get("/api/reports/shelf/{shelf_code}")
def download_shelf_report(
    shelf_code: str,
    format: str = Query(default="pdf", pattern="^(pdf|csv)$"),
    db: Session = Depends(get_db),
):
    detail = build_shelf_detail(db, shelf_code)
    if detail is None:
        raise HTTPException(status_code=404, detail=f"Shelf '{shelf_code}' not found.")
    s = get_or_init_settings(db)
    latest_orm = None
    if detail.latest_inspection:
        latest_orm = db.query(ShelfInspection).filter(ShelfInspection.id == detail.latest_inspection.id).first()

    if format == "csv":
        content = generate_shelf_report_csv(detail, currency_symbol=s.currency_symbol)
        return Response(
            content=content,
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="Shelf_{detail.shelf_code}_Report.csv"'},
        )

    content = generate_shelf_report_pdf(detail, latest_orm, currency_symbol=s.currency_symbol)
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="Shelf_{detail.shelf_code}_Report.pdf"'},
    )


@router.get("/api/reports/{inspection_id}")
def download_inspection_report(
    inspection_id: int,
    format: str = Query(default="pdf", pattern="^(pdf|csv)$"),
    db: Session = Depends(get_db),
):
    insp = db.query(ShelfInspection).filter(ShelfInspection.id == inspection_id).first()
    if insp is None:
        raise HTTPException(status_code=404, detail="Inspection not found.")
    s = get_or_init_settings(db)
    sym = s.currency_symbol

    if format == "csv":
        content = generate_inspection_csv(insp, currency_symbol=sym)
        return Response(
            content=content,
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{insp.inspection_code}_report.csv"'},
        )

    content = generate_inspection_pdf(insp, currency_symbol=sym)
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{insp.inspection_code}_report.pdf"'},
    )


@router.get("/api/settings", response_model=AppSettingsOut)
def get_app_settings(db: Session = Depends(get_db)):
    s = get_or_init_settings(db)
    db.commit()
    return serialize_settings(s)


@router.put("/api/settings", response_model=AppSettingsOut)
def update_app_settings(
    payload: AppSettingsUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    s = get_or_init_settings(db)
    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        setattr(s, k, v)

    if not (s.risk_low_max < s.risk_medium_max < s.risk_high_max):
        raise HTTPException(
            status_code=422,
            detail="Financial risk thresholds must satisfy: low_max < medium_max < high_max.",
        )

    db.commit()
    db.refresh(s)
    return serialize_settings(s)


@router.get("/api/samples")
def list_sample_images(
    shelf_id: str | None = Query(default=None),
    category: str | None = Query(default=None),
    scenario: str | None = Query(default=None),
):
    if not settings.samples_path.exists():
        return {"samples": [], "generation_status_summary": None, "open_vocab_evaluation": None}

    meta_file = settings.samples_path / "sample_metadata.json"
    meta_doc: dict = {}
    if meta_file.exists():
        try:
            meta_doc = json.loads(meta_file.read_text(encoding="utf-8"))
        except Exception:
            meta_doc = {}

    entries: list[dict] = []
    seen_paths: set[str] = set()

    for item in meta_doc.get("samples", []):
        rel_path = item.get("relative_path", "")
        disk_path = (settings.samples_path / rel_path).resolve()
        if not rel_path or not disk_path.exists() or not disk_path.is_file():
            continue
        seen_paths.add(rel_path)
        entries.append(
            {
                "sample_id": item.get("sample_id", rel_path),
                "name": rel_path,
                "filename": item.get("filename", disk_path.name),
                "url": f"/api/media/samples/{rel_path}",
                "shelf_id": item.get("shelf_id", "A3"),
                "shelf_category": item.get("shelf_category", "Soft Drinks"),
                "stock_scenario": item.get("stock_scenario", "Sample"),
                "expected_products": item.get("expected_products", []),
                "verified_visible_counts": item.get("verified_visible_counts", {}),
                "total_verified_units": item.get("total_verified_units", 0),
                "description": item.get("description", ""),
                "image_source": item.get("image_source", "ai_generated"),
                "is_synthetic": item.get("is_synthetic", True),
                "supported_detection_model": item.get("supported_detection_model", "Custom YOLOv8n"),
                "resolution": item.get("resolution", "1280x960"),
                "size_kb": round(disk_path.stat().st_size / 1024.0, 1),
            }
        )

    # Include legacy flat A3 sample photos so existing presets/tests remain intact
    exts = {".jpg", ".jpeg", ".png", ".webp"}
    for f in sorted([p for p in settings.samples_path.iterdir() if p.is_file() and p.suffix.lower() in exts], key=lambda p: p.name):
        if f.name in seen_paths:
            continue
        entries.append(
            {
                "sample_id": f"LEGACY-{f.stem.upper()}",
                "name": f.name,
                "filename": f.name,
                "url": f"/api/media/samples/{f.name}",
                "shelf_id": "A3",
                "shelf_category": "Soft Drinks",
                "stock_scenario": "Legacy Benchmark",
                "expected_products": ["Coke", "Pepsi", "Sprite"],
                "verified_visible_counts": {},
                "total_verified_units": 0,
                "description": f"Legacy beverage shelf test sample ({f.name}).",
                "image_source": "benchmark_sample",
                "is_synthetic": False,
                "supported_detection_model": "Custom YOLOv8n (models/best.pt)",
                "resolution": "Original",
                "size_kb": round(f.stat().st_size / 1024.0, 1),
            }
        )

    if shelf_id and shelf_id != "all":
        entries = [e for e in entries if e["shelf_id"].lower() == shelf_id.strip().lower()]
    if category and category != "all":
        entries = [e for e in entries if e["shelf_category"].lower() == category.strip().lower()]
    if scenario and scenario != "all":
        entries = [e for e in entries if e["stock_scenario"].lower() == scenario.strip().lower()]

    return {
        "samples": entries,
        "synthetic_disclosure": meta_doc.get("synthetic_disclosure"),
        "generation_status_summary": meta_doc.get("generation_status_summary"),
        "open_vocab_evaluation": meta_doc.get("open_vocab_evaluation"),
    }


@router.post("/api/demo/reset")
def reset_demo_inspections(
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """Reset non-seed inspection records back to baseline demo state while keeping shelves, products, models & samples."""
    non_seed = db.query(ShelfInspection).filter(ShelfInspection.is_demo_seed.is_(False)).all()
    deleted_count = len(non_seed)
    for insp in non_seed:
        db.delete(insp)
    db.flush()

    if db.query(ShelfInspection).filter(ShelfInspection.is_demo_seed.is_(True)).count() == 0:
        a3 = db.query(Shelf).filter(Shelf.shelf_code == "A3").first()
        products = {p.name: p for p in db.query(Product).all()}
        if a3 and all(k in products for k in ("Coke", "Pepsi", "Sprite")):
            seed_baseline_demo_inspection(db, a3, products, "samples/A3/critical_stock.jpg")

    db.commit()
    return {
        "message": f"Presentation demo state reset ({deleted_count} session inspection(s) cleared; shelves, products, and models preserved)."
    }


@router.get("/api/system/info")
def get_system_info(db: Session = Depends(get_db)):
    meta = get_model_metadata()
    train_count = len(list((settings.samples_path.parent / "data" / "images" / "train").glob("*.jpg"))) if (settings.samples_path.parent / "data" / "images" / "train").exists() else 0
    val_count = len(list((settings.samples_path.parent / "data" / "images" / "val").glob("*.jpg"))) if (settings.samples_path.parent / "data" / "images" / "val").exists() else 0
    test_count = len(list((settings.samples_path.parent / "data" / "images" / "test").glob("*.jpg"))) if (settings.samples_path.parent / "data" / "images" / "test").exists() else 0

    return {
        "app_name": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "model": meta,
        "dataset": {
            "classes": ["Coke", "Pepsi", "Sprite"],
            "train_images": train_count,
            "val_images": val_count,
            "test_images": test_count,
        },
        "recorded_training_metrics": {
            "logged_epochs": 3,
            "configured_target_epochs_in_script": 50,
            "precision_epoch_3": 0.38287,
            "recall_epoch_3": 0.80952,
            "map50_epoch_3": 0.50715,
            "map50_95_epoch_3": 0.41801,
            "note": (
                "Existing weights (models/best.pt) come from a 3-epoch YOLOv8n run recorded in results.csv; "
                "HSV chromatic brand refinement and IoU/IoMin deduplication are applied during inference."
            ),
        },
        "shelf_count": db.query(Shelf).filter(Shelf.status == "active").count(),
        "inspection_count": db.query(ShelfInspection).count(),
        "product_count": db.query(Product).count(),
    }
