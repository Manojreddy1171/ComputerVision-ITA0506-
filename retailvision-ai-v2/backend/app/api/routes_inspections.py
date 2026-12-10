import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_admin
from app.core.config import settings
from app.database.session import get_db
from app.models.entities import (
    Alert,
    AppSettings,
    ModelRegistry,
    Product,
    ProductDetection,
    RestockingTask,
    RevenueEstimate,
    Shelf,
    ShelfInspection,
    ShelfProductAssignment,
    StockAnalysisResult,
    User,
)
from app.repositories.serializers import serialize_inspection_detail, serialize_inspection_summary
from app.repositories.shelf_queries import get_or_init_settings
from app.schemas.schemas import InspectionDetailOut, InspectionListOut, ManualAuditRequest
from app.services.detection import draw_detections_on_image, run_detection_pipeline
from app.services.preprocessing import run_preprocessing_pipeline, save_image_pair
from app.services.revenue_analysis import compute_inspection_revenue_estimates
from app.services.stock_analysis import (
    ShelfAnalysisSummary,
    StockCondition,
    evaluate_manual_shelf_audit,
    evaluate_shelf_stock,
)

router = APIRouter(prefix="/api/inspections", tags=["Inspections"])


def _persist_analysis_children(
    db: Session,
    inspection: ShelfInspection,
    shelf: Shelf,
    stock_summary: ShelfAnalysisSummary,
    rev_computations: list,
    app_settings: AppSettings,
) -> None:
    """Persist normalized stock analysis, revenue risk estimates, prioritized tasks, and alerts for an inspection."""
    for sr in stock_summary.items:
        db.add(
            StockAnalysisResult(
                inspection_id=inspection.id,
                shelf_id=shelf.id,
                product_id=sr.product_id,
                product_name=sr.product_name,
                detected_quantity=sr.detected_quantity,
                target_quantity=sr.target_quantity,
                min_threshold=sr.min_threshold,
                shortage_quantity=sr.shortage_quantity,
                availability_pct=sr.availability_pct,
                avg_confidence=sr.avg_confidence,
                stock_condition=sr.stock_condition,
                recommended_restock_qty=sr.recommended_restock_qty,
                recommendation_text=sr.recommendation_text,
            )
        )

    for rc in rev_computations:
        db.add(
            RevenueEstimate(
                inspection_id=inspection.id,
                shelf_id=shelf.id,
                product_id=rc.product_id,
                product_name=rc.product_name,
                detected_quantity=rc.detected_quantity,
                selling_price_snapshot=rc.selling_price,
                cost_price_snapshot=rc.cost_price,
                hourly_demand_snapshot=rc.hourly_demand,
                demand_source=rc.demand_source,
                restocking_duration_hours=rc.restocking_duration_hours,
                expected_demand=rc.expected_demand,
                unmet_demand=rc.unmet_demand,
                potential_revenue_loss=rc.potential_revenue_loss,
                potential_profit_loss=rc.potential_profit_loss,
                protected_revenue_estimate=rc.protected_revenue_estimate,
                risk_level=rc.risk_level,
                priority_rank=rc.priority_rank,
                is_reliable_estimate=rc.is_reliable_estimate,
                reliability_note=rc.reliability_note,
            )
        )

    rev_by_name = {rc.product_name: rc for rc in rev_computations}
    for sr in stock_summary.items:
        rc = rev_by_name.get(sr.product_name)
        rev_risk = rc.potential_revenue_loss if rc else 0.0
        rlevel = rc.risk_level if rc else "low"
        rank = rc.priority_rank if rc else 99

        if sr.stock_condition in (StockCondition.OUT_OF_STOCK, StockCondition.LOW_STOCK, StockCondition.VERIFICATION_REQUIRED):
            if sr.stock_condition == StockCondition.VERIFICATION_REQUIRED:
                rec_msg = f"[{shelf.shelf_code}] Reinspect {sr.product_name} because image quality or detection certainty is insufficient."
                sev = "warning"
                atype = "verification"
            elif rank == 1 and rev_risk > 0:
                rec_msg = (
                    f"[{shelf.shelf_code}] Restock {sr.product_name} first — highest projected revenue risk "
                    f"({app_settings.currency_symbol}{rev_risk:.0f}). Add {sr.recommended_restock_qty} units to restore target ({sr.target_quantity})."
                )
                sev = "critical" if sr.stock_condition == StockCondition.OUT_OF_STOCK else "warning"
                atype = "stockout" if sr.stock_condition == StockCondition.OUT_OF_STOCK else "revenue_risk"
            else:
                rec_msg = sr.recommendation_text
                sev = "critical" if sr.stock_condition == StockCondition.OUT_OF_STOCK else "warning"
                atype = "stockout" if sr.stock_condition == StockCondition.OUT_OF_STOCK else "low_stock"

            db.add(
                RestockingTask(
                    inspection_id=inspection.id,
                    shelf_id=shelf.id,
                    shelf_code=shelf.shelf_code,
                    product_id=sr.product_id,
                    product_name=sr.product_name,
                    priority_rank=rank,
                    shortage_quantity=sr.shortage_quantity,
                    recommended_quantity=sr.recommended_restock_qty,
                    revenue_at_risk=rev_risk,
                    risk_level=rlevel,
                    recommendation_message=rec_msg,
                    status="pending",
                )
            )
            db.add(
                Alert(
                    inspection_id=inspection.id,
                    shelf_id=shelf.id,
                    shelf_code=shelf.shelf_code,
                    product_id=sr.product_id,
                    product_name=sr.product_name,
                    severity=sev,
                    alert_type=atype,
                    title=f"[{shelf.shelf_code}] {sr.product_name}: {sr.stock_condition}",
                    message=rec_msg,
                    is_resolved=False,
                )
            )


def _load_active_shelf(db: Session, shelf_code: str) -> Shelf:
    shelf = (
        db.query(Shelf)
        .options(joinedload(Shelf.assignments).joinedload(ShelfProductAssignment.product))
        .filter(Shelf.shelf_code.ilike(shelf_code.strip()))
        .first()
    )
    if shelf is None:
        raise HTTPException(status_code=404, detail=f"Shelf '{shelf_code}' not found.")
    if shelf.status != "active":
        raise HTTPException(status_code=400, detail=f"Shelf '{shelf.shelf_code}' is archived and cannot accept inspections.")
    return shelf


@router.post("/analyze", response_model=InspectionDetailOut, status_code=status.HTTP_201_CREATED)
async def analyze_shelf_inspection(
    shelf_code: str = Form(default="A3"),
    file: UploadFile | None = File(default=None),
    sample_name: str | None = Form(default=None),
    source_type: str = Form(default="upload"),
    confidence_threshold: float | None = Form(default=None),
    iou_threshold: float | None = Form(default=None),
    preprocessing_enabled: bool | None = Form(default=None),
    hsv_refinement_enabled: bool | None = Form(default=None),
    restocking_duration_hours: float | None = Form(default=None),
    notes: str | None = Form(default=None),
    db: Session = Depends(get_db),
):
    shelf = _load_active_shelf(db, shelf_code)
    if not shelf.ai_supported:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Shelf {shelf.shelf_code} ({shelf.name}) does not have an active trained YOLO model assigned. "
                "Please use Manual Stock Audit for this shelf or assign a trained model in Model Management."
            ),
        )

    app_settings = get_or_init_settings(db)
    conf = confidence_threshold if confidence_threshold is not None else app_settings.confidence_threshold
    iou = iou_threshold if iou_threshold is not None else app_settings.iou_threshold
    preproc = preprocessing_enabled if preprocessing_enabled is not None else app_settings.preprocessing_enabled
    hsv_ref = hsv_refinement_enabled if hsv_refinement_enabled is not None else app_settings.hsv_refinement_enabled

    if not (0.05 <= conf <= 0.95):
        raise HTTPException(status_code=422, detail="Confidence threshold must be between 0.05 and 0.95.")
    if not (0.10 <= iou <= 0.90):
        raise HTTPException(status_code=422, detail="IoU threshold must be between 0.10 and 0.90.")
    if restocking_duration_hours is not None and not (1.0 <= restocking_duration_hours <= 48.0):
        raise HTTPException(status_code=422, detail="Restocking duration must be between 1 and 48 hours.")

    if file is not None and file.filename:
        raw_bytes = await file.read()
        orig_filename = Path(file.filename).name
        effective_source = source_type if source_type in ("upload", "camera") else "upload"
    elif sample_name:
        base_samples = settings.samples_path.resolve()
        sample_file = (base_samples / sample_name.lstrip("/")).resolve()
        if not sample_file.is_relative_to(base_samples) or not sample_file.exists() or not sample_file.is_file():
            raise HTTPException(status_code=404, detail=f"Sample shelf image '{sample_name}' not found.")
        raw_bytes = sample_file.read_bytes()
        orig_filename = sample_file.name
        effective_source = "sample"
    else:
        raise HTTPException(status_code=400, detail="Either an image file or a sample_name must be provided.")

    try:
        prep = run_preprocessing_pipeline(
            file_bytes=raw_bytes,
            original_filename=orig_filename,
            preprocessing_enabled=preproc,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    det_out = run_detection_pipeline(
        img_bgr=prep.processed_bgr,
        conf_threshold=conf,
        iou_threshold=iou,
        hsv_refinement_enabled=hsv_ref,
    )
    annotated_bgr = draw_detections_on_image(prep.processed_bgr, det_out.detections)
    orig_rel, ann_rel = save_image_pair(
        prep.original_bgr,
        annotated_bgr,
        prep.safe_filename,
        processed_bgr=prep.processed_bgr,
    )
    prep_rel = orig_rel.replace("_orig.jpg", "_prep.jpg") if orig_rel.endswith("_orig.jpg") else orig_rel

    # Determine shelf-assigned products and supported classes
    assigned_products = [a.product for a in shelf.assignments if a.product and a.product.status == "active"]
    assignment_overrides = {a.product_id: (a.target_quantity, a.min_threshold) for a in shelf.assignments}
    if not assigned_products:
        assigned_products = db.query(Product).filter(Product.is_model_supported.is_(True), Product.status == "active").all()

    shelf_classes = det_out.supported_classes
    if shelf.model_id:
        reg_model = db.query(ModelRegistry).filter(ModelRegistry.id == shelf.model_id).first()
        if reg_model:
            try:
                parsed = json.loads(reg_model.supported_classes_json or "[]")
                if isinstance(parsed, list) and parsed:
                    shelf_classes = [str(c) for c in parsed]
            except Exception:
                pass

    product_by_name = {p.name: p for p in assigned_products}
    stock_summary = evaluate_shelf_stock(
        aggregated_detections=det_out.aggregated,
        tracked_products=assigned_products,
        image_quality_status=prep.quality_status,
        model_mode=det_out.model_mode,
        supported_classes=shelf_classes,
        assignment_overrides=assignment_overrides,
        shelf_code=shelf.shelf_code,
    )

    rev_computations, total_rev_risk, total_prof_risk, highest_risk_prod = compute_inspection_revenue_estimates(
        db=db,
        stock_items=stock_summary.items,
        app_settings=app_settings,
        restocking_duration_override=restocking_duration_hours,
        model_mode=det_out.model_mode,
    )

    insp_code = f"INSP-{shelf.shelf_code}-{uuid.uuid4().hex[:6].upper()}"
    inspection = ShelfInspection(
        inspection_code=insp_code,
        shelf_id=shelf.id,
        shelf_code=shelf.shelf_code,
        shelf_name=shelf.name,
        inspection_type="ai_yolo",
        source_type=effective_source,
        original_filename=orig_filename,
        original_image_path=orig_rel,
        preprocessed_image_path=prep_rel,
        annotated_image_path=ann_rel,
        image_width=prep.width,
        image_height=prep.height,
        file_size_kb=prep.file_size_kb,
        brightness_score=prep.brightness_score,
        sharpness_score=prep.sharpness_score,
        image_quality_status=prep.quality_status,
        image_quality_warnings=json.dumps(prep.quality_warnings),
        model_mode=det_out.model_mode,
        model_name=det_out.model_name,
        confidence_threshold=conf,
        iou_threshold=iou,
        preprocessing_enabled=preproc,
        hsv_refinement_enabled=hsv_ref,
        total_detected_items=len(det_out.detections),
        avg_confidence=det_out.avg_confidence,
        overall_availability_pct=stock_summary.overall_availability_pct,
        shelf_health_status=stock_summary.shelf_health_status,
        total_revenue_at_risk=total_rev_risk,
        total_profit_at_risk=total_prof_risk,
        highest_risk_product=highest_risk_prod,
        currency=app_settings.currency_code,
        is_demo_seed=False,
        notes=notes,
    )
    db.add(inspection)
    db.flush()

    for det in det_out.detections:
        prod = product_by_name.get(det.class_name)
        db.add(
            ProductDetection(
                inspection_id=inspection.id,
                product_id=prod.id if prod else None,
                detected_label=det.class_name,
                yolo_raw_label=det.yolo_raw_label,
                confidence=det.confidence,
                bbox_x1=det.bbox[0],
                bbox_y1=det.bbox[1],
                bbox_x2=det.bbox[2],
                bbox_y2=det.bbox[3],
                hsv_refined=det.hsv_refined,
            )
        )

    _persist_analysis_children(db, inspection, shelf, stock_summary, rev_computations, app_settings)

    if prep.quality_warnings:
        db.add(
            Alert(
                inspection_id=inspection.id,
                shelf_id=shelf.id,
                shelf_code=shelf.shelf_code,
                product_id=None,
                product_name=None,
                severity="warning" if prep.quality_status == "warning" else "critical",
                alert_type="image_quality",
                title=f"[{shelf.shelf_code}] Image Quality {prep.quality_status.title()}",
                message=" ".join(prep.quality_warnings),
                is_resolved=False,
            )
        )

    db.commit()
    db.refresh(inspection)
    return serialize_inspection_detail(inspection)


@router.post("/manual-audit", response_model=InspectionDetailOut, status_code=status.HTTP_201_CREATED)
def submit_manual_stock_audit(
    payload: ManualAuditRequest,
    db: Session = Depends(get_db),
):
    """Record a verified human physical count audit for shelves without an automated YOLO model."""
    shelf = _load_active_shelf(db, payload.shelf_code)
    if not payload.items:
        raise HTTPException(status_code=422, detail="At least one product count item must be provided.")

    app_settings = get_or_init_settings(db)
    assignments = {a.product_id: a for a in shelf.assignments if a.product is not None}
    products_by_id = {p.id: p for p in db.query(Product).all()}

    audit_entries = []
    total_units = 0
    for item in payload.items:
        prod = products_by_id.get(item.product_id)
        if prod is None:
            raise HTTPException(status_code=404, detail=f"Product #{item.product_id} not found.")
        assign = assignments.get(item.product_id)
        target_qty = assign.target_quantity if assign else prod.target_stock_qty
        min_thresh = assign.min_threshold if assign else prod.min_stock_threshold
        audit_entries.append((prod, item.verified_quantity, target_qty, min_thresh))
        total_units += item.verified_quantity

    stock_summary = evaluate_manual_shelf_audit(audit_entries, shelf_code=shelf.shelf_code)
    rev_computations, total_rev_risk, total_prof_risk, highest_risk_prod = compute_inspection_revenue_estimates(
        db=db,
        stock_items=stock_summary.items,
        app_settings=app_settings,
        restocking_duration_override=payload.restocking_duration_hours,
        model_mode="manual",
    )

    insp_code = f"AUDIT-{shelf.shelf_code}-{uuid.uuid4().hex[:6].upper()}"
    inspection = ShelfInspection(
        inspection_code=insp_code,
        shelf_id=shelf.id,
        shelf_code=shelf.shelf_code,
        shelf_name=shelf.name,
        inspection_type="manual_audit",
        source_type="manual",
        original_filename="manual_stock_audit",
        original_image_path="",
        preprocessed_image_path="",
        annotated_image_path="",
        image_width=0,
        image_height=0,
        file_size_kb=0.0,
        brightness_score=140.0,
        sharpness_score=180.0,
        image_quality_status="good",
        image_quality_warnings=json.dumps([]),
        model_mode="manual",
        model_name="Verified Manual Stock Audit",
        confidence_threshold=1.0,
        iou_threshold=0.0,
        preprocessing_enabled=False,
        hsv_refinement_enabled=False,
        total_detected_items=total_units,
        avg_confidence=1.0,
        overall_availability_pct=stock_summary.overall_availability_pct,
        shelf_health_status=stock_summary.shelf_health_status,
        total_revenue_at_risk=total_rev_risk,
        total_profit_at_risk=total_prof_risk,
        highest_risk_product=highest_risk_prod,
        currency=app_settings.currency_code,
        is_demo_seed=False,
        notes=payload.notes or f"Manual physical shelf stock audit for {shelf.shelf_code} ({shelf.name}).",
    )
    db.add(inspection)
    db.flush()

    _persist_analysis_children(db, inspection, shelf, stock_summary, rev_computations, app_settings)
    db.commit()
    db.refresh(inspection)
    return serialize_inspection_detail(inspection)


@router.get("", response_model=InspectionListOut)
def list_inspections(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
    shelf_code: str | None = Query(default=None),
    inspection_type: str | None = Query(default=None),
    search: str | None = Query(default=None),
    model_mode: str | None = Query(default=None),
    quality_status: str | None = Query(default=None),
    include_demo: bool = Query(default=True),
    db: Session = Depends(get_db),
):
    query = db.query(ShelfInspection)
    if not include_demo:
        query = query.filter(ShelfInspection.is_demo_seed.is_(False))
    if shelf_code and shelf_code != "all":
        query = query.filter(ShelfInspection.shelf_code.ilike(shelf_code.strip()))
    if inspection_type and inspection_type != "all":
        query = query.filter(ShelfInspection.inspection_type == inspection_type)
    if search:
        like = f"%{search.strip()}%"
        query = query.filter(
            (ShelfInspection.inspection_code.ilike(like))
            | (ShelfInspection.shelf_code.ilike(like))
            | (ShelfInspection.shelf_name.ilike(like))
            | (ShelfInspection.original_filename.ilike(like))
            | (ShelfInspection.highest_risk_product.ilike(like))
        )
    if model_mode and model_mode != "all":
        query = query.filter(ShelfInspection.model_mode == model_mode)
    if quality_status and quality_status != "all":
        query = query.filter(ShelfInspection.image_quality_status == quality_status)

    total = query.count()
    items = (
        query.order_by(ShelfInspection.created_at.desc(), ShelfInspection.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return InspectionListOut(
        items=[serialize_inspection_summary(i) for i in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{inspection_id}", response_model=InspectionDetailOut)
def get_inspection(inspection_id: int, db: Session = Depends(get_db)):
    insp = db.query(ShelfInspection).filter(ShelfInspection.id == inspection_id).first()
    if insp is None:
        raise HTTPException(status_code=404, detail="Inspection not found.")
    return serialize_inspection_detail(insp)


@router.delete("/{inspection_id}")
def delete_inspection(
    inspection_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    insp = db.query(ShelfInspection).filter(ShelfInspection.id == inspection_id).first()
    if insp is None:
        raise HTTPException(status_code=404, detail="Inspection not found.")
    code = insp.inspection_code
    db.delete(insp)
    db.commit()
    return {"message": f"Inspection {code} deleted."}
