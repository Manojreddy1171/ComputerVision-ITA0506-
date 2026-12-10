import re

from sqlalchemy.orm import Session, joinedload

from app.models.entities import (
    Alert,
    AppSettings,
    ModelRegistry,
    Product,
    RestockingTask,
    Shelf,
    ShelfInspection,
    ShelfProductAssignment,
    Store,
)
from app.repositories.serializers import (
    serialize_alert,
    serialize_inspection_summary,
    serialize_revenue_estimate,
    serialize_shelf_detail,
    serialize_shelf_summary,
    serialize_stock_result,
    serialize_task,
)
from app.schemas.schemas import (
    CategoryDistPoint,
    ShelfDetailOut,
    ShelfSummaryOut,
    StoreDashboardSummaryOut,
)
from app.services.revenue_analysis import resolve_hourly_demand


def shelf_sort_key(code: str) -> tuple[str, int, str]:
    m = re.match(r"^([A-Za-z]+)(\d+)$", (code or "").strip())
    if m:
        return (m.group(1).upper(), int(m.group(2)), code)
    return ("ZZZ", 999999, code or "")


def get_or_init_settings(db: Session) -> AppSettings:
    s = db.query(AppSettings).filter(AppSettings.id == 1).first()
    if s is None:
        s = AppSettings(id=1)
        db.add(s)
        db.flush()
    return s


def get_latest_inspections_by_shelf(db: Session, include_demo: bool = True) -> dict[int, ShelfInspection]:
    q = db.query(ShelfInspection).filter(ShelfInspection.shelf_id.is_not(None))
    if not include_demo:
        q = q.filter(ShelfInspection.is_demo_seed.is_(False))
    inspections = q.order_by(ShelfInspection.created_at.desc(), ShelfInspection.id.desc()).all()
    latest_map: dict[int, ShelfInspection] = {}
    for insp in inspections:
        if insp.shelf_id is not None and insp.shelf_id not in latest_map:
            latest_map[insp.shelf_id] = insp
    return latest_map


def _compute_shelf_priorities(
    shelves: list[Shelf],
    latest_map: dict[int, ShelfInspection],
) -> dict[int, int | None]:
    ranked_candidates: list[tuple[int, float, int]] = []
    severity_order = {"Critical": 3, "Low Stock": 2, "Attention Needed": 2, "Verification Required": 1, "Healthy": 0}
    for sh in shelves:
        insp = latest_map.get(sh.id)
        if insp is None:
            continue
        sev = severity_order.get(insp.shelf_health_status, 0)
        if sev > 0 or insp.total_revenue_at_risk > 0:
            ranked_candidates.append((sh.id, float(insp.total_revenue_at_risk), sev))

    ranked_candidates.sort(key=lambda x: (-x[2], -x[1], x[0]))
    prio_map: dict[int, int | None] = {sh.id: None for sh in shelves}
    for idx, (sid, _, _) in enumerate(ranked_candidates, start=1):
        prio_map[sid] = idx
    return prio_map


def build_shelf_summary_list(
    db: Session,
    include_archived: bool = False,
    include_demo: bool = True,
) -> list[ShelfSummaryOut]:
    q = db.query(Shelf).options(joinedload(Shelf.assignments))
    if not include_archived:
        q = q.filter(Shelf.status == "active")
    shelves = sorted(q.all(), key=lambda sh: shelf_sort_key(sh.shelf_code))

    models = {m.id: m for m in db.query(ModelRegistry).all()}
    latest_map = get_latest_inspections_by_shelf(db, include_demo=include_demo)
    prio_map = _compute_shelf_priorities(shelves, latest_map)

    return [
        serialize_shelf_summary(
            sh,
            models.get(sh.model_id) if sh.model_id else None,
            latest_map.get(sh.id),
            restocking_priority=prio_map.get(sh.id),
        )
        for sh in shelves
    ]


def build_shelf_detail(
    db: Session,
    shelf_code: str,
    include_demo: bool = True,
) -> ShelfDetailOut | None:
    shelf = (
        db.query(Shelf)
        .options(joinedload(Shelf.assignments).joinedload(ShelfProductAssignment.product))
        .filter(Shelf.shelf_code.ilike(shelf_code.strip()))
        .first()
    )
    if shelf is None:
        return None

    model_obj = db.query(ModelRegistry).filter(ModelRegistry.id == shelf.model_id).first() if shelf.model_id else None

    insp_q = db.query(ShelfInspection).filter(ShelfInspection.shelf_id == shelf.id)
    if not include_demo:
        insp_q = insp_q.filter(ShelfInspection.is_demo_seed.is_(False))
    inspections = insp_q.order_by(ShelfInspection.created_at.desc(), ShelfInspection.id.desc()).all()

    resolved_rates: dict[int, float] = {}
    for a in shelf.assignments:
        if a.product:
            rate, _ = resolve_hourly_demand(db, a.product)
            resolved_rates[a.product.id] = rate

    all_active = db.query(Shelf).filter(Shelf.status == "active").all()
    latest_map = get_latest_inspections_by_shelf(db, include_demo=include_demo)
    prio_map = _compute_shelf_priorities(all_active, latest_map)

    return serialize_shelf_detail(
        shelf=shelf,
        model_obj=model_obj,
        inspections=inspections,
        resolved_rates=resolved_rates,
        restocking_priority=prio_map.get(shelf.id),
    )


def build_store_dashboard_summary(
    db: Session,
    category: str | None = None,
    shelf_code: str | None = None,
    include_demo: bool = True,
) -> StoreDashboardSummaryOut:
    app_settings = get_or_init_settings(db)
    store = db.query(Store).first()
    store_name = store.name if store else "RetailVision Supermarket"
    store_location = store.location if store else "Main Floor"

    shelves = build_shelf_summary_list(db, include_archived=False, include_demo=include_demo)
    if category and category != "all":
        shelves = [s for s in shelves if s.category_name.lower() == category.lower()]
    if shelf_code and shelf_code != "all":
        shelves = [s for s in shelves if s.shelf_code.lower() == shelf_code.lower()]

    shelf_ids = [s.id for s in shelves]
    latest_map = get_latest_inspections_by_shelf(db, include_demo=include_demo)
    relevant_latest = [latest_map[sid] for sid in shelf_ids if sid in latest_map]

    healthy = sum(1 for s in shelves if s.health_status == "Healthy")
    low_stock = sum(1 for s in shelves if s.health_status == "Low Stock")
    critical = sum(1 for s in shelves if s.health_status == "Critical")
    verif = sum(1 for s in shelves if s.health_status == "Verification Required")
    uninspected = sum(1 for s in shelves if s.health_status == "Not Inspected")
    inspected_shelves = len(shelves) - uninspected

    inspected_avails = [s.availability_pct for s in shelves if s.availability_pct is not None]
    store_avail = round(sum(inspected_avails) / len(inspected_avails), 1) if inspected_avails else 0.0

    # Aggregate strictly over latest inspection per shelf to avoid duplicate counting
    total_rev_risk = round(sum(s.estimated_revenue_loss for s in shelves), 2)
    total_prof_risk = round(sum(insp.total_profit_at_risk for insp in relevant_latest), 2)
    total_detected = sum(s.detected_stock_total for s in shelves)

    highest_shelf_obj = max(
        (s for s in shelves if s.estimated_revenue_loss > 0),
        key=lambda x: x.estimated_revenue_loss,
        default=None,
    )
    highest_shelf = (
        f"{highest_shelf_obj.shelf_code} ({highest_shelf_obj.name})"
        if highest_shelf_obj
        else None
    )

    # Find highest risk single product across latest shelf inspections
    product_risk_totals: dict[str, float] = {}
    stock_breakdown = []
    revenue_breakdown = []
    for insp in relevant_latest:
        for sr in insp.stock_results:
            stock_breakdown.append(serialize_stock_result(sr))
        for re_item in insp.revenue_estimates:
            revenue_breakdown.append(serialize_revenue_estimate(re_item))
            if re_item.is_reliable_estimate:
                product_risk_totals[re_item.product_name] = (
                    product_risk_totals.get(re_item.product_name, 0.0) + float(re_item.potential_revenue_loss)
                )

    revenue_breakdown.sort(key=lambda r: -r.potential_revenue_loss)
    highest_product = (
        max(product_risk_totals.items(), key=lambda kv: kv[1])[0]
        if product_risk_totals and max(product_risk_totals.values()) > 0
        else None
    )

    # Category distribution
    cat_agg: dict[str, dict] = {}
    for s in shelves:
        entry = cat_agg.setdefault(s.category_name, {"shelves": 0, "products": 0, "risk": 0.0})
        entry["shelves"] += 1
        entry["products"] += s.assigned_product_count
        entry["risk"] = round(entry["risk"] + s.estimated_revenue_loss, 2)

    category_dist = [
        CategoryDistPoint(
            category=cname,
            shelf_count=vals["shelves"],
            product_count=vals["products"],
            revenue_at_risk=vals["risk"],
        )
        for cname, vals in cat_agg.items()
    ]

    latest_insp_ids = [insp.id for insp in relevant_latest]
    recent_alerts = []
    priority_tasks = []
    if latest_insp_ids:
        alerts = (
            db.query(Alert)
            .filter(Alert.inspection_id.in_(latest_insp_ids))
            .order_by(Alert.created_at.desc(), Alert.id.desc())
            .limit(12)
            .all()
        )
        recent_alerts = [serialize_alert(a) for a in alerts]

        tasks = (
            db.query(RestockingTask)
            .filter(RestockingTask.inspection_id.in_(latest_insp_ids))
            .order_by(RestockingTask.revenue_at_risk.desc(), RestockingTask.priority_rank.asc())
            .limit(15)
            .all()
        )
        priority_tasks = [serialize_task(t) for t in tasks]

    insp_q = db.query(ShelfInspection)
    if shelf_ids:
        insp_q = insp_q.filter(ShelfInspection.shelf_id.in_(shelf_ids))
    if not include_demo:
        insp_q = insp_q.filter(ShelfInspection.is_demo_seed.is_(False))
    total_completed = insp_q.count()
    recent_insps = [
        serialize_inspection_summary(i)
        for i in insp_q.order_by(ShelfInspection.created_at.desc(), ShelfInspection.id.desc()).limit(8).all()
    ]

    monitored_products = db.query(Product).filter(Product.status == "active").count()

    return StoreDashboardSummaryOut(
        store_name=store_name,
        store_location=store_location,
        total_shelves=len(shelves),
        inspected_shelves=inspected_shelves,
        healthy_shelves=healthy,
        low_stock_shelves=low_stock,
        critical_shelves=critical,
        uninspected_shelves=uninspected,
        verification_shelves=verif,
        total_monitored_products=monitored_products,
        total_detected_products=total_detected,
        store_availability_pct=store_avail,
        total_estimated_revenue_at_risk=total_rev_risk,
        total_estimated_profit_at_risk=total_prof_risk,
        highest_risk_shelf=highest_shelf,
        highest_risk_product=highest_product,
        total_completed_inspections=total_completed,
        shelves=shelves,
        category_distribution=category_dist,
        stock_breakdown=stock_breakdown,
        revenue_breakdown=revenue_breakdown,
        recent_alerts=recent_alerts,
        priority_tasks=priority_tasks,
        recent_inspections=recent_insps,
        currency_symbol=app_settings.currency_symbol,
    )
