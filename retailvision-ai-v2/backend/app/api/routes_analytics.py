
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.entities import RevenueEstimate, ShelfInspection
from app.repositories.serializers import (
    serialize_inspection_summary,
    serialize_revenue_estimate,
    serialize_stock_result,
)
from app.repositories.shelf_queries import (
    build_store_dashboard_summary,
    get_latest_inspections_by_shelf,
    get_or_init_settings,
)
from app.schemas.schemas import (
    DashboardTrendsOut,
    RevenueCalculateRequest,
    RevenueCalculateResponse,
    RevenueInputItem,
    RevenueScenarioRequest,
    RevenueScenarioResponse,
    ScenarioPoint,
    StoreDashboardSummaryOut,
    TrendPoint,
)
from app.services.revenue_analysis import calculate_product_revenue_risk, rank_revenue_computations

router = APIRouter(tags=["Analytics & Dashboard"])


@router.get("/api/dashboard/summary", response_model=StoreDashboardSummaryOut)
def get_dashboard_summary(
    category: str | None = Query(default=None),
    shelf_code: str | None = Query(default=None),
    include_demo: bool = Query(default=True),
    db: Session = Depends(get_db),
):
    return build_store_dashboard_summary(
        db=db,
        category=category,
        shelf_code=shelf_code,
        include_demo=include_demo,
    )


@router.get("/api/dashboard/trends", response_model=DashboardTrendsOut)
def get_dashboard_trends(
    shelf_code: str | None = Query(default=None),
    product_name: str | None = Query(default=None),
    include_demo: bool = Query(default=True),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    q = db.query(ShelfInspection)
    if not include_demo:
        q = q.filter(ShelfInspection.is_demo_seed.is_(False))
    if shelf_code and shelf_code != "all":
        q = q.filter(ShelfInspection.shelf_code.ilike(shelf_code.strip()))

    inspections = q.order_by(ShelfInspection.created_at.desc(), ShelfInspection.id.desc()).limit(limit).all()
    inspections.reverse()

    points: list[TrendPoint] = []
    for insp in inspections:
        if product_name and product_name != "all":
            sr = next((x for x in insp.stock_results if x.product_name.lower() == product_name.lower()), None)
            re_item = next((x for x in insp.revenue_estimates if x.product_name.lower() == product_name.lower()), None)
            points.append(
                TrendPoint(
                    inspection_code=insp.inspection_code,
                    shelf_code=insp.shelf_code,
                    timestamp=insp.created_at,
                    total_detected_items=sr.detected_quantity if sr else 0,
                    overall_availability_pct=sr.availability_pct if sr else 0.0,
                    total_revenue_at_risk=re_item.potential_revenue_loss if re_item else 0.0,
                    is_demo_seed=insp.is_demo_seed,
                )
            )
        else:
            points.append(
                TrendPoint(
                    inspection_code=insp.inspection_code,
                    shelf_code=insp.shelf_code,
                    timestamp=insp.created_at,
                    total_detected_items=insp.total_detected_items,
                    overall_availability_pct=insp.overall_availability_pct,
                    total_revenue_at_risk=insp.total_revenue_at_risk,
                    is_demo_seed=insp.is_demo_seed,
                )
            )
    return DashboardTrendsOut(points=points)


@router.get("/api/inventory/status")
def get_inventory_status(
    shelf_code: str | None = Query(default=None),
    search: str | None = Query(default=None),
    condition: str | None = Query(default=None),
    include_demo: bool = Query(default=True),
    db: Session = Depends(get_db),
):
    latest_map = get_latest_inspections_by_shelf(db, include_demo=include_demo)
    inspections = list(latest_map.values())
    if shelf_code and shelf_code != "all":
        inspections = [i for i in inspections if i.shelf_code.lower() == shelf_code.strip().lower()]

    if not inspections:
        return {"inspection": None, "items": []}

    inspections.sort(key=lambda i: i.created_at, reverse=True)
    primary = inspections[0]

    rows = []
    for insp in inspections:
        for sr in insp.stock_results:
            item_out = serialize_stock_result(sr).model_dump()
            item_out["shelf_code"] = insp.shelf_code
            item_out["shelf_name"] = insp.shelf_name
            item_out["inspection_type"] = insp.inspection_type
            item_out["inspection_code"] = insp.inspection_code
            rows.append(item_out)

    if search:
        q = search.strip().lower()
        rows = [r for r in rows if q in r["product_name"].lower() or q in r["shelf_code"].lower()]
    if condition and condition != "all":
        rows = [r for r in rows if r["stock_condition"].lower() == condition.lower()]

    return {
        "inspection": serialize_inspection_summary(primary),
        "items": rows,
    }


@router.post("/api/revenue/calculate", response_model=RevenueCalculateResponse)
def calculate_revenue_dynamic(payload: RevenueCalculateRequest, db: Session = Depends(get_db)):
    s = get_or_init_settings(db)
    thresholds = (float(s.risk_low_max), float(s.risk_medium_max), float(s.risk_high_max))

    comps = []
    for item in payload.items:
        try:
            comp = calculate_product_revenue_risk(
                product_id=item.product_id,
                product_name=item.product_name,
                detected_quantity=item.detected_quantity,
                selling_price=item.selling_price,
                cost_price=item.cost_price,
                hourly_demand=item.hourly_demand,
                demand_source=item.demand_source,
                restocking_duration_hours=payload.restocking_duration_hours,
                is_reliable=item.is_reliable,
                reliability_note=item.reliability_note,
                risk_thresholds=thresholds,
            )
            comps.append(comp)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    ranked = rank_revenue_computations(comps)
    total_rev = round(sum(c.potential_revenue_loss for c in ranked if c.is_reliable_estimate), 2)
    total_prof = round(
        sum(c.potential_profit_loss for c in ranked if c.is_reliable_estimate and c.potential_profit_loss is not None),
        2,
    )
    total_unmet = round(sum(c.unmet_demand for c in ranked if c.is_reliable_estimate), 2)
    highest = next((c.product_name for c in ranked if c.is_reliable_estimate and c.potential_revenue_loss > 0), None)

    out_items = [
        serialize_revenue_estimate(
            RevenueEstimate(
                product_id=c.product_id,
                product_name=c.product_name,
                detected_quantity=c.detected_quantity,
                selling_price_snapshot=c.selling_price,
                cost_price_snapshot=c.cost_price,
                hourly_demand_snapshot=c.hourly_demand,
                demand_source=c.demand_source,
                restocking_duration_hours=c.restocking_duration_hours,
                expected_demand=c.expected_demand,
                unmet_demand=c.unmet_demand,
                potential_revenue_loss=c.potential_revenue_loss,
                potential_profit_loss=c.potential_profit_loss,
                protected_revenue_estimate=c.protected_revenue_estimate,
                risk_level=c.risk_level,
                priority_rank=c.priority_rank,
                is_reliable_estimate=c.is_reliable_estimate,
                reliability_note=c.reliability_note,
            )
        )
        for c in ranked
    ]

    return RevenueCalculateResponse(
        restocking_duration_hours=payload.restocking_duration_hours,
        total_estimated_revenue_loss=total_rev,
        total_estimated_profit_loss=total_prof,
        total_unmet_demand=total_unmet,
        total_protected_revenue=total_rev,
        highest_risk_product=highest,
        currency_symbol=s.currency_symbol,
        disclaimer="All calculations represent projected demand-based risk over visible shelf stock and do not represent booked accounting revenue loss.",
        items=out_items,
    )


@router.get("/api/revenue/history")
def get_revenue_history(
    shelf_code: str | None = Query(default=None),
    include_demo: bool = Query(default=True),
    db: Session = Depends(get_db),
):
    q = db.query(ShelfInspection)
    if not include_demo:
        q = q.filter(ShelfInspection.is_demo_seed.is_(False))
    if shelf_code and shelf_code != "all":
        q = q.filter(ShelfInspection.shelf_code.ilike(shelf_code.strip()))
    inspections = q.order_by(ShelfInspection.created_at.asc(), ShelfInspection.id.asc()).limit(50).all()

    history = []
    for insp in inspections:
        by_product = {r.product_name: r.potential_revenue_loss for r in insp.revenue_estimates}
        history.append(
            {
                "inspection_id": insp.id,
                "inspection_code": insp.inspection_code,
                "shelf_code": insp.shelf_code,
                "shelf_name": insp.shelf_name,
                "timestamp": insp.created_at,
                "total_revenue_at_risk": insp.total_revenue_at_risk,
                "total_profit_at_risk": insp.total_profit_at_risk,
                "highest_risk_product": insp.highest_risk_product,
                "is_demo_seed": insp.is_demo_seed,
                "breakdown": by_product,
            }
        )
    return {"items": history}


@router.post("/api/revenue/scenarios", response_model=RevenueScenarioResponse)
def run_revenue_scenarios(
    payload: RevenueScenarioRequest,
    shelf_code: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    s = get_or_init_settings(db)
    thresholds = (float(s.risk_low_max), float(s.risk_medium_max), float(s.risk_high_max))

    items = payload.items
    if not items:
        latest_map = get_latest_inspections_by_shelf(db, include_demo=True)
        chosen = list(latest_map.values())
        if shelf_code and shelf_code != "all":
            chosen = [i for i in chosen if i.shelf_code.lower() == shelf_code.strip().lower()]
        if not chosen:
            return RevenueScenarioResponse(currency_symbol=s.currency_symbol, scenarios=[])

        items = [
            RevenueInputItem(
                product_id=r.product_id,
                product_name=f"{r.product_name} ({insp.shelf_code})" if not shelf_code else r.product_name,
                detected_quantity=r.detected_quantity,
                selling_price=r.selling_price_snapshot,
                cost_price=r.cost_price_snapshot,
                hourly_demand=r.hourly_demand_snapshot,
                demand_source=r.demand_source,
                is_reliable=r.is_reliable_estimate,
                reliability_note=r.reliability_note,
            )
            for insp in chosen
            for r in insp.revenue_estimates
        ]

    scenarios: list[ScenarioPoint] = []
    for dur in payload.durations:
        if dur < 0 or dur > 168:
            raise HTTPException(status_code=422, detail=f"Invalid scenario duration {dur}.")
        comps = [
            calculate_product_revenue_risk(
                product_id=it.product_id,
                product_name=it.product_name,
                detected_quantity=it.detected_quantity,
                selling_price=it.selling_price,
                cost_price=it.cost_price,
                hourly_demand=it.hourly_demand,
                demand_source=it.demand_source,
                restocking_duration_hours=dur,
                is_reliable=it.is_reliable,
                reliability_note=it.reliability_note,
                risk_thresholds=thresholds,
            )
            for it in items
        ]
        ranked = rank_revenue_computations(comps)
        tot_rev = round(sum(c.potential_revenue_loss for c in ranked if c.is_reliable_estimate), 2)
        tot_prof = round(
            sum(c.potential_profit_loss for c in ranked if c.is_reliable_estimate and c.potential_profit_loss is not None),
            2,
        )
        tot_unmet = round(sum(c.unmet_demand for c in ranked if c.is_reliable_estimate), 2)
        highest = next((c.product_name for c in ranked if c.is_reliable_estimate and c.potential_revenue_loss > 0), None)
        scenarios.append(
            ScenarioPoint(
                duration_hours=dur,
                total_revenue_loss=tot_rev,
                total_profit_loss=tot_prof,
                total_unmet_demand=tot_unmet,
                highest_risk_product=highest,
                breakdown={c.product_name: c.potential_revenue_loss for c in ranked},
            )
        )

    return RevenueScenarioResponse(currency_symbol=s.currency_symbol, scenarios=scenarios)
