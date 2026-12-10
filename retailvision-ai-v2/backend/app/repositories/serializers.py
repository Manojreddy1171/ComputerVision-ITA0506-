import json

from app.models.entities import (
    Alert,
    AppSettings,
    ModelRegistry,
    Product,
    ProductCategory,
    RestockingTask,
    RevenueEstimate,
    Shelf,
    ShelfInspection,
    StockAnalysisResult,
)
from app.schemas.schemas import (
    AlertOut,
    AppSettingsOut,
    CategoryOut,
    DetectionOut,
    InspectionDetailOut,
    InspectionSummaryOut,
    ModelRegistryOut,
    ProductOut,
    RestockingTaskOut,
    RevenueEstimateOut,
    ShelfAssignedProductOut,
    ShelfDetailOut,
    ShelfSummaryOut,
    StockAnalysisOut,
)


def _media_url(path_str: str | None) -> str:
    if not path_str:
        return ""
    clean = path_str.lstrip("/")
    return f"/api/media/{clean}"


def _preprocessed_url(insp: ShelfInspection) -> str:
    if insp.preprocessed_image_path:
        return _media_url(insp.preprocessed_image_path)
    if not insp.original_image_path:
        return ""
    if insp.original_image_path.endswith("_orig.jpg"):
        return _media_url(insp.original_image_path.replace("_orig.jpg", "_prep.jpg"))
    return _media_url(insp.original_image_path)


def _parse_json_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        val = json.loads(raw)
        return [str(x) for x in val] if isinstance(val, list) else []
    except Exception:
        return []


def map_health_to_color(health_status: str) -> str:
    norm = (health_status or "").strip().lower()
    if norm == "healthy":
        return "green"
    if norm in ("low stock", "attention needed"):
        return "amber"
    if norm == "critical":
        return "red"
    if norm == "verification required":
        return "purple"
    return "gray"


def serialize_category(c: ProductCategory) -> CategoryOut:
    return CategoryOut(
        id=c.id,
        name=c.name,
        slug=c.slug,
        description=c.description,
        color_hex=c.color_hex,
    )


def serialize_model_registry(m: ModelRegistry) -> ModelRegistryOut:
    return ModelRegistryOut(
        id=m.id,
        name=m.name,
        model_key=m.model_key,
        framework=m.framework,
        weights_path=m.weights_path,
        supported_classes=_parse_json_list(m.supported_classes_json),
        model_type=m.model_type,
        is_active=m.is_active,
        notes=m.notes,
        created_at=m.created_at,
    )


def serialize_product(
    p: Product,
    derived_rate: float | None = None,
    sales_count: int = 0,
    assigned_shelves: list[str] | None = None,
) -> ProductOut:
    shelves = assigned_shelves
    if shelves is None:
        shelves = sorted({a.shelf.shelf_code for a in p.shelf_assignments if a.shelf and a.shelf.status == "active"})
    return ProductOut(
        id=p.id,
        sku=p.sku,
        name=p.name,
        category=p.category,
        image_url=p.image_url,
        selling_price=p.selling_price,
        cost_price=p.cost_price,
        min_stock_threshold=p.min_stock_threshold,
        target_stock_qty=p.target_stock_qty,
        default_hourly_demand=p.default_hourly_demand,
        restocking_duration_hours=p.restocking_duration_hours,
        is_model_supported=p.is_model_supported,
        status=p.status,
        derived_hourly_demand=derived_rate,
        sales_record_count=sales_count,
        assigned_shelves=shelves,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


def serialize_stock_result(sr: StockAnalysisResult) -> StockAnalysisOut:
    return StockAnalysisOut(
        id=sr.id,
        shelf_id=sr.shelf_id,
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


def serialize_revenue_estimate(re_item: RevenueEstimate) -> RevenueEstimateOut:
    return RevenueEstimateOut(
        id=re_item.id,
        shelf_id=re_item.shelf_id,
        product_id=re_item.product_id,
        product_name=re_item.product_name,
        detected_quantity=re_item.detected_quantity,
        selling_price_snapshot=re_item.selling_price_snapshot,
        cost_price_snapshot=re_item.cost_price_snapshot,
        hourly_demand_snapshot=re_item.hourly_demand_snapshot,
        demand_source=re_item.demand_source,
        restocking_duration_hours=re_item.restocking_duration_hours,
        expected_demand=re_item.expected_demand,
        unmet_demand=re_item.unmet_demand,
        potential_revenue_loss=re_item.potential_revenue_loss,
        potential_profit_loss=re_item.potential_profit_loss,
        protected_revenue_estimate=re_item.protected_revenue_estimate,
        risk_level=re_item.risk_level,
        priority_rank=re_item.priority_rank,
        is_reliable_estimate=re_item.is_reliable_estimate,
        reliability_note=re_item.reliability_note,
    )


def serialize_task(t: RestockingTask) -> RestockingTaskOut:
    return RestockingTaskOut(
        id=t.id,
        inspection_id=t.inspection_id,
        shelf_id=t.shelf_id,
        shelf_code=t.shelf_code,
        product_id=t.product_id,
        product_name=t.product_name,
        priority_rank=t.priority_rank,
        shortage_quantity=t.shortage_quantity,
        recommended_quantity=t.recommended_quantity,
        revenue_at_risk=t.revenue_at_risk,
        risk_level=t.risk_level,
        recommendation_message=t.recommendation_message,
        status=t.status,
        completed_at=t.completed_at,
        created_at=t.created_at,
        updated_at=t.updated_at,
    )


def serialize_alert(a: Alert) -> AlertOut:
    return AlertOut(
        id=a.id,
        inspection_id=a.inspection_id,
        shelf_id=a.shelf_id,
        shelf_code=a.shelf_code,
        product_id=a.product_id,
        product_name=a.product_name,
        severity=a.severity,
        alert_type=a.alert_type,
        title=a.title,
        message=a.message,
        is_resolved=a.is_resolved,
        created_at=a.created_at,
    )


def serialize_inspection_summary(insp: ShelfInspection) -> InspectionSummaryOut:
    return InspectionSummaryOut(
        id=insp.id,
        inspection_code=insp.inspection_code,
        shelf_id=insp.shelf_id,
        shelf_code=insp.shelf_code,
        shelf_name=insp.shelf_name,
        inspection_type=insp.inspection_type,
        source_type=insp.source_type,
        original_filename=insp.original_filename,
        original_image_url=_media_url(insp.original_image_path),
        preprocessed_image_url=_preprocessed_url(insp),
        annotated_image_url=_media_url(insp.annotated_image_path),
        image_width=insp.image_width,
        image_height=insp.image_height,
        file_size_kb=insp.file_size_kb,
        brightness_score=insp.brightness_score,
        sharpness_score=insp.sharpness_score,
        image_quality_status=insp.image_quality_status,
        image_quality_warnings=_parse_json_list(insp.image_quality_warnings),
        model_mode=insp.model_mode,
        model_name=insp.model_name,
        confidence_threshold=insp.confidence_threshold,
        iou_threshold=insp.iou_threshold,
        preprocessing_enabled=insp.preprocessing_enabled,
        hsv_refinement_enabled=insp.hsv_refinement_enabled,
        total_detected_items=insp.total_detected_items,
        avg_confidence=insp.avg_confidence,
        overall_availability_pct=insp.overall_availability_pct,
        shelf_health_status=insp.shelf_health_status,
        total_revenue_at_risk=insp.total_revenue_at_risk,
        total_profit_at_risk=insp.total_profit_at_risk,
        highest_risk_product=insp.highest_risk_product,
        currency=insp.currency,
        is_demo_seed=insp.is_demo_seed,
        notes=insp.notes,
        created_at=insp.created_at,
    )


def serialize_inspection_detail(insp: ShelfInspection) -> InspectionDetailOut:
    base = serialize_inspection_summary(insp)
    detections = [
        DetectionOut(
            id=d.id,
            detected_label=d.detected_label,
            yolo_raw_label=d.yolo_raw_label,
            confidence=d.confidence,
            bbox_x1=d.bbox_x1,
            bbox_y1=d.bbox_y1,
            bbox_x2=d.bbox_x2,
            bbox_y2=d.bbox_y2,
            hsv_refined=d.hsv_refined,
        )
        for d in insp.detections
    ]
    return InspectionDetailOut(
        **base.model_dump(),
        detections=detections,
        stock_results=[serialize_stock_result(sr) for sr in insp.stock_results],
        revenue_estimates=[
            serialize_revenue_estimate(r)
            for r in sorted(insp.revenue_estimates, key=lambda x: x.priority_rank)
        ],
        restocking_tasks=[
            serialize_task(t)
            for t in sorted(insp.restocking_tasks, key=lambda x: x.priority_rank)
        ],
        alerts=[serialize_alert(a) for a in insp.alerts],
    )


def serialize_shelf_summary(
    shelf: Shelf,
    model_obj: ModelRegistry | None,
    latest_insp: ShelfInspection | None,
    restocking_priority: int | None = None,
) -> ShelfSummaryOut:
    target_total = sum(a.target_quantity for a in shelf.assignments)
    if latest_insp is not None:
        health = "Low Stock" if latest_insp.shelf_health_status == "Attention Needed" else latest_insp.shelf_health_status
        color = map_health_to_color(health)
        avail_pct = latest_insp.overall_availability_pct
        detected_total = latest_insp.total_detected_items
        rev_loss = latest_insp.total_revenue_at_risk
        highest_prod = latest_insp.highest_risk_product
        last_img = _media_url(latest_insp.annotated_image_path or latest_insp.original_image_path)
    else:
        health = "Not Inspected"
        color = "gray"
        avail_pct = None
        detected_total = 0
        rev_loss = 0.0
        highest_prod = None
        last_img = _media_url(shelf.default_image_path) if shelf.default_image_path else None

    return ShelfSummaryOut(
        id=shelf.id,
        shelf_code=shelf.shelf_code,
        name=shelf.name,
        category_name=shelf.category_name,
        aisle_zone=shelf.aisle_zone,
        floor_row=shelf.floor_row,
        floor_col=shelf.floor_col,
        model_id=shelf.model_id,
        model_name=model_obj.name if model_obj else None,
        ai_supported=shelf.ai_supported,
        supported_classes=_parse_json_list(model_obj.supported_classes_json) if model_obj else [],
        status=shelf.status,
        assigned_product_count=len(shelf.assignments),
        target_stock_total=target_total,
        detected_stock_total=detected_total,
        availability_pct=avail_pct,
        health_status=health,
        status_color=color,
        estimated_revenue_loss=rev_loss,
        highest_risk_product=highest_prod,
        restocking_priority=restocking_priority,
        last_inspection_id=latest_insp.id if latest_insp else None,
        last_inspection_code=latest_insp.inspection_code if latest_insp else None,
        last_inspection_type=latest_insp.inspection_type if latest_insp else None,
        last_inspected_at=latest_insp.created_at if latest_insp else None,
        last_image_url=last_img,
        is_demo_seed=latest_insp.is_demo_seed if latest_insp else False,
    )


def serialize_shelf_detail(
    shelf: Shelf,
    model_obj: ModelRegistry | None,
    inspections: list[ShelfInspection],
    resolved_rates: dict[int, float],
    restocking_priority: int | None = None,
) -> ShelfDetailOut:
    latest = inspections[0] if inspections else None
    summary = serialize_shelf_summary(shelf, model_obj, latest, restocking_priority=restocking_priority)
    assigned = [
        ShelfAssignedProductOut(
            assignment_id=a.id,
            product_id=a.product.id,
            sku=a.product.sku,
            product_name=a.product.name,
            category=a.product.category,
            selling_price=a.product.selling_price,
            cost_price=a.product.cost_price,
            target_quantity=a.target_quantity,
            min_threshold=a.min_threshold,
            hourly_demand=resolved_rates.get(a.product.id, a.product.default_hourly_demand),
            restocking_duration_hours=a.product.restocking_duration_hours,
            is_model_supported=a.product.is_model_supported,
        )
        for a in sorted(shelf.assignments, key=lambda x: x.display_order)
        if a.product is not None
    ]
    return ShelfDetailOut(
        **summary.model_dump(),
        assigned_products=assigned,
        latest_inspection=serialize_inspection_detail(latest) if latest else None,
        inspection_history=[serialize_inspection_summary(i) for i in inspections[:20]],
    )


def serialize_settings(s: AppSettings) -> AppSettingsOut:
    return AppSettingsOut(
        confidence_threshold=s.confidence_threshold,
        iou_threshold=s.iou_threshold,
        preprocessing_enabled=s.preprocessing_enabled,
        hsv_refinement_enabled=s.hsv_refinement_enabled,
        default_min_stock_threshold=s.default_min_stock_threshold,
        default_target_stock_qty=s.default_target_stock_qty,
        default_restocking_duration_hours=s.default_restocking_duration_hours,
        risk_low_max=s.risk_low_max,
        risk_medium_max=s.risk_medium_max,
        risk_high_max=s.risk_high_max,
        currency_code=s.currency_code,
        currency_symbol=s.currency_symbol,
        theme_mode=s.theme_mode,
    )
