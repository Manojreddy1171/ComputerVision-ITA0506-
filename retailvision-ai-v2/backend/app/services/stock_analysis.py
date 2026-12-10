from dataclasses import dataclass


class StockCondition:
    AVAILABLE = "Available"
    LOW_STOCK = "Low Stock"
    OUT_OF_STOCK = "Out of Stock"
    VERIFICATION_REQUIRED = "Verification Required"


@dataclass
class ProductStockAnalysis:
    product_id: int | None
    product_name: str
    detected_quantity: int
    target_quantity: int
    min_threshold: int
    shortage_quantity: int
    availability_pct: float
    avg_confidence: float | None
    stock_condition: str
    recommended_restock_qty: int
    recommendation_text: str


@dataclass
class ShelfAnalysisSummary:
    items: list[ProductStockAnalysis]
    overall_availability_pct: float
    shelf_health_status: str  # Healthy | Low Stock | Attention Needed | Critical | Verification Required


def classify_product_condition(
    detected_qty: int,
    min_threshold: int = 5,
    image_quality_status: str = "good",
    avg_confidence: float | None = None,
    model_mode: str = "custom",
) -> str:
    """
    Classify product stock condition:
      - Verification Required: COCO fallback mode, poor image quality, zero detections on warning image,
        or very uncertain confidence (<0.35) on imperfect image.
      - Available: detected_qty >= min_threshold
      - Low Stock: 1 <= detected_qty < min_threshold
      - Out of Stock: detected_qty == 0 when evidence is reliable
    """
    if model_mode not in ("custom", "manual"):
        return StockCondition.VERIFICATION_REQUIRED
    if model_mode == "custom":
        if image_quality_status == "poor":
            return StockCondition.VERIFICATION_REQUIRED
        if detected_qty == 0 and image_quality_status == "warning":
            return StockCondition.VERIFICATION_REQUIRED
        if detected_qty > 0 and avg_confidence is not None and avg_confidence < 0.35 and image_quality_status != "good":
            return StockCondition.VERIFICATION_REQUIRED

    if detected_qty >= min_threshold:
        return StockCondition.AVAILABLE
    if detected_qty >= 1:
        return StockCondition.LOW_STOCK
    return StockCondition.OUT_OF_STOCK


def _compute_shelf_health(items: list[ProductStockAnalysis]) -> tuple[float, str]:
    overall_pct = round(sum(r.availability_pct for r in items) / len(items), 1) if items else 0.0
    conditions = {r.stock_condition for r in items}
    if StockCondition.VERIFICATION_REQUIRED in conditions:
        health = "Verification Required"
    elif StockCondition.OUT_OF_STOCK in conditions:
        health = "Critical"
    elif StockCondition.LOW_STOCK in conditions:
        health = "Low Stock"
    else:
        health = "Healthy"
    return overall_pct, health


def evaluate_shelf_stock(
    aggregated_detections: dict[str, dict],
    tracked_products: list,
    image_quality_status: str = "good",
    model_mode: str = "custom",
    supported_classes: list[str] | None = None,
    assignment_overrides: dict[int, tuple[int, int]] | None = None,
    shelf_code: str = "A3",
) -> ShelfAnalysisSummary:
    """
    Evaluate shelf condition across tracked products assigned to a shelf.
    In COCO fallback mode, generic detections are flagged Verification Required without fabricating brand stock.
    """
    results: list[ProductStockAnalysis] = []

    if model_mode != "custom":
        for label, info in aggregated_detections.items():
            qty = int(info.get("count", 0))
            conf = info.get("avg_conf")
            results.append(
                ProductStockAnalysis(
                    product_id=None,
                    product_name=f"{label} (COCO Demo)",
                    detected_quantity=qty,
                    target_quantity=5,
                    min_threshold=5,
                    shortage_quantity=max(5 - qty, 0),
                    availability_pct=min(round((qty / 5) * 100.0, 1), 100.0),
                    avg_confidence=conf,
                    stock_condition=StockCondition.VERIFICATION_REQUIRED,
                    recommended_restock_qty=0,
                    recommendation_text=(
                        f"[{shelf_code}] Detected {qty} generic '{label}' object(s) in COCO demo mode. "
                        "Custom trained model weights are required for brand-specific inventory decisions."
                    ),
                )
            )
        if not results:
            results.append(
                ProductStockAnalysis(
                    product_id=None,
                    product_name="Unverified Shelf (COCO Demo)",
                    detected_quantity=0,
                    target_quantity=5,
                    min_threshold=5,
                    shortage_quantity=5,
                    availability_pct=0.0,
                    avg_confidence=None,
                    stock_condition=StockCondition.VERIFICATION_REQUIRED,
                    recommended_restock_qty=0,
                    recommendation_text="COCO demo mode active; custom model weights required for brand inventory.",
                )
            )
        return ShelfAnalysisSummary(
            items=results,
            overall_availability_pct=0.0,
            shelf_health_status="Verification Required",
        )

    product_by_name = {
        p.name: p
        for p in tracked_products
        if p.status == "active" and (supported_classes is None or p.name in supported_classes or p.is_model_supported)
    }
    expected_names = list(product_by_name.keys())
    if supported_classes:
        for cname in supported_classes:
            if cname not in expected_names and cname in product_by_name:
                expected_names.append(cname)

    for pname in expected_names:
        prod = product_by_name[pname]
        det_info = aggregated_detections.get(pname, {})
        qty = int(det_info.get("count", 0))
        avg_conf = det_info.get("avg_conf") if qty > 0 else None

        override = assignment_overrides.get(prod.id) if assignment_overrides else None
        raw_target = override[0] if override else int(prod.target_stock_qty)
        raw_min = override[1] if override else int(prod.min_stock_threshold)

        min_thresh = max(1, raw_min)
        target_qty = max(min_thresh, raw_target)
        shortage = max(min_thresh - qty, 0)
        restock_qty = max(target_qty - qty, 0)
        avail_pct = min(round((qty / min_thresh) * 100.0, 1), 100.0)

        condition = classify_product_condition(
            detected_qty=qty,
            min_threshold=min_thresh,
            image_quality_status=image_quality_status,
            avg_confidence=avg_conf,
            model_mode=model_mode,
        )

        if condition == StockCondition.VERIFICATION_REQUIRED:
            rec_text = (
                f"[{shelf_code}] Reinspect {pname} because image quality or detection certainty is uncertain."
            )
        elif condition == StockCondition.OUT_OF_STOCK:
            rec_text = (
                f"[{shelf_code}] {pname} shows 0 visible units. Add {restock_qty} units immediately to restore target ({target_qty})."
            )
        elif condition == StockCondition.LOW_STOCK:
            rec_text = (
                f"[{shelf_code}] Add {restock_qty} {pname} units to restore target (visible: {qty}, min: {min_thresh})."
            )
        else:
            rec_text = (
                f"[{shelf_code}] {pname} visible stock is healthy ({qty} units; minimum {min_thresh})."
            )

        results.append(
            ProductStockAnalysis(
                product_id=prod.id,
                product_name=pname,
                detected_quantity=qty,
                target_quantity=target_qty,
                min_threshold=min_thresh,
                shortage_quantity=shortage,
                availability_pct=avail_pct,
                avg_confidence=avg_conf,
                stock_condition=condition,
                recommended_restock_qty=restock_qty if condition != StockCondition.VERIFICATION_REQUIRED else 0,
                recommendation_text=rec_text,
            )
        )

    overall_pct, health = _compute_shelf_health(results)
    return ShelfAnalysisSummary(
        items=results,
        overall_availability_pct=overall_pct,
        shelf_health_status=health,
    )


def evaluate_manual_shelf_audit(
    audit_entries: list[tuple[object, int, int, int]],
    shelf_code: str,
) -> ShelfAnalysisSummary:
    """
    Evaluate shelf condition for human-verified Manual Stock Audits on shelves without custom YOLO models.
    audit_entries: list of (Product, verified_qty, target_qty, min_threshold).
    """
    results: list[ProductStockAnalysis] = []
    for prod, qty, raw_target, raw_min in audit_entries:
        min_thresh = max(1, int(raw_min))
        target_qty = max(min_thresh, int(raw_target))
        shortage = max(min_thresh - qty, 0)
        restock_qty = max(target_qty - qty, 0)
        avail_pct = min(round((qty / min_thresh) * 100.0, 1), 100.0)

        condition = classify_product_condition(
            detected_qty=qty,
            min_threshold=min_thresh,
            image_quality_status="good",
            avg_confidence=None,
            model_mode="manual",
        )
        if condition == StockCondition.OUT_OF_STOCK:
            rec_text = f"[{shelf_code}] {prod.name} manual audit: 0 units on shelf. Restock {restock_qty} units immediately."
        elif condition == StockCondition.LOW_STOCK:
            rec_text = f"[{shelf_code}] {prod.name} manual audit: {qty} units (min {min_thresh}). Add {restock_qty} units."
        else:
            rec_text = f"[{shelf_code}] {prod.name} manual audit verified healthy ({qty}/{target_qty} units)."

        results.append(
            ProductStockAnalysis(
                product_id=prod.id,
                product_name=prod.name,
                detected_quantity=qty,
                target_quantity=target_qty,
                min_threshold=min_thresh,
                shortage_quantity=shortage,
                availability_pct=avail_pct,
                avg_confidence=None,
                stock_condition=condition,
                recommended_restock_qty=restock_qty,
                recommendation_text=rec_text,
            )
        )

    overall_pct, health = _compute_shelf_health(results)
    return ShelfAnalysisSummary(
        items=results,
        overall_availability_pct=overall_pct,
        shelf_health_status=health,
    )
