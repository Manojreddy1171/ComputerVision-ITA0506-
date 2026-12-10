from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.models.entities import AppSettings, Product, SalesHistory
from app.services.stock_analysis import ProductStockAnalysis, StockCondition

MIN_HISTORICAL_RECORDS = 3


@dataclass
class ProductRevenueComputation:
    product_id: int | None
    product_name: str
    detected_quantity: int
    selling_price: float
    cost_price: float | None
    hourly_demand: float
    demand_source: str
    restocking_duration_hours: float
    expected_demand: float
    unmet_demand: float
    potential_revenue_loss: float
    potential_profit_loss: float | None
    protected_revenue_estimate: float
    risk_level: str
    priority_rank: int
    is_reliable_estimate: bool
    reliability_note: str | None


def resolve_hourly_demand(db: Session, product: Product) -> tuple[float, str]:
    """
    Compute average hourly sales rate from SalesHistory when >= MIN_HISTORICAL_RECORDS exist;
    otherwise return the configured manual/default hourly demand rate.
    """
    records = (
        db.query(SalesHistory)
        .filter(SalesHistory.product_id == product.id)
        .all()
    )
    if len(records) >= MIN_HISTORICAL_RECORDS:
        total_units = sum(max(0.0, r.units_sold) for r in records)
        total_hours = sum(max(0.1, r.hours_observed) for r in records)
        rate = round(total_units / total_hours, 2) if total_hours > 0 else float(product.default_hourly_demand)
        has_only_demo = all(r.source == "demo_seed" for r in records)
        return rate, ("demo_assumption" if has_only_demo else "historical_sales")

    return float(product.default_hourly_demand), "manual_config"


def classify_financial_risk(
    revenue_loss: float,
    low_max: float = 100.0,
    medium_max: float = 300.0,
    high_max: float = 600.0,
) -> str:
    """Classify estimated revenue loss into low, medium, high, or critical risk."""
    if revenue_loss <= low_max:
        return "low"
    if revenue_loss <= medium_max:
        return "medium"
    if revenue_loss <= high_max:
        return "high"
    return "critical"


def calculate_product_revenue_risk(
    product_id: int | None,
    product_name: str,
    detected_quantity: int,
    selling_price: float,
    cost_price: float | None,
    hourly_demand: float,
    demand_source: str,
    restocking_duration_hours: float,
    is_reliable: bool = True,
    reliability_note: str | None = None,
    risk_thresholds: tuple[float, float, float] = (100.0, 300.0, 600.0),
) -> ProductRevenueComputation:
    """
    Module 4 formulas:
      Expected Demand = Average Hourly Sales Rate * Expected Restocking Duration
      Unmet Demand = max(0, Expected Demand - Available Shelf Quantity)
      Potential Revenue Loss = Unmet Demand * Product Selling Price
      Potential Profit Loss = Unmet Demand * (Selling Price - Cost Price)
    """
    if selling_price <= 0:
        raise ValueError(f"Selling price for {product_name} must be greater than zero.")
    if cost_price is not None and cost_price < 0:
        raise ValueError(f"Cost price for {product_name} cannot be negative.")
    if hourly_demand < 0:
        raise ValueError(f"Hourly demand for {product_name} cannot be negative.")
    if restocking_duration_hours < 0:
        raise ValueError("Restocking duration cannot be negative.")
    if detected_quantity < 0:
        raise ValueError("Detected quantity cannot be negative.")

    if not is_reliable:
        return ProductRevenueComputation(
            product_id=product_id,
            product_name=product_name,
            detected_quantity=detected_quantity,
            selling_price=round(selling_price, 2),
            cost_price=round(cost_price, 2) if cost_price is not None else None,
            hourly_demand=round(hourly_demand, 2),
            demand_source=demand_source,
            restocking_duration_hours=round(restocking_duration_hours, 2),
            expected_demand=0.0,
            unmet_demand=0.0,
            potential_revenue_loss=0.0,
            potential_profit_loss=0.0 if cost_price is not None else None,
            protected_revenue_estimate=0.0,
            risk_level="low",
            priority_rank=99,
            is_reliable_estimate=False,
            reliability_note=reliability_note
            or "Detection or image quality is unreliable; financial risk is withheld pending reinspection.",
        )

    expected_demand = round(hourly_demand * restocking_duration_hours, 2)
    unmet_demand = round(max(0.0, expected_demand - float(detected_quantity)), 2)
    potential_rev_loss = round(unmet_demand * selling_price, 2)
    potential_profit_loss = (
        round(unmet_demand * (selling_price - cost_price), 2)
        if cost_price is not None
        else None
    )
    risk_level = classify_financial_risk(potential_rev_loss, *risk_thresholds)

    return ProductRevenueComputation(
        product_id=product_id,
        product_name=product_name,
        detected_quantity=detected_quantity,
        selling_price=round(selling_price, 2),
        cost_price=round(cost_price, 2) if cost_price is not None else None,
        hourly_demand=round(hourly_demand, 2),
        demand_source=demand_source,
        restocking_duration_hours=round(restocking_duration_hours, 2),
        expected_demand=expected_demand,
        unmet_demand=unmet_demand,
        potential_revenue_loss=potential_rev_loss,
        potential_profit_loss=potential_profit_loss,
        protected_revenue_estimate=potential_rev_loss,
        risk_level=risk_level,
        priority_rank=1,
        is_reliable_estimate=True,
        reliability_note=reliability_note,
    )


def rank_revenue_computations(items: list[ProductRevenueComputation]) -> list[ProductRevenueComputation]:
    """Sort reliable high-loss products first and assign sequential priority_rank."""
    sorted_items = sorted(
        items,
        key=lambda x: (
            not x.is_reliable_estimate,
            -x.potential_revenue_loss,
            -x.unmet_demand,
            x.product_name,
        ),
    )
    for idx, item in enumerate(sorted_items, start=1):
        item.priority_rank = idx
    return sorted_items


def compute_inspection_revenue_estimates(
    db: Session,
    stock_items: list[ProductStockAnalysis],
    app_settings: AppSettings,
    restocking_duration_override: float | None = None,
    model_mode: str = "custom",
) -> tuple[list[ProductRevenueComputation], float, float, str | None]:
    """Compute and rank revenue risk estimates for all stock items from a shelf inspection."""
    thresholds = (
        float(app_settings.risk_low_max),
        float(app_settings.risk_medium_max),
        float(app_settings.risk_high_max),
    )

    if model_mode not in ("custom", "manual"):
        # Never produce brand revenue estimates from generic COCO detections
        unverified = [
            calculate_product_revenue_risk(
                product_id=None,
                product_name=s.product_name,
                detected_quantity=s.detected_quantity,
                selling_price=40.0,
                cost_price=None,
                hourly_demand=0.0,
                demand_source="unverified_demo",
                restocking_duration_hours=restocking_duration_override or app_settings.default_restocking_duration_hours,
                is_reliable=False,
                reliability_note="COCO fallback detections cannot be mapped to brand pricing or financial loss.",
                risk_thresholds=thresholds,
            )
            for s in stock_items
        ]
        return rank_revenue_computations(unverified), 0.0, 0.0, None

    products = {p.id: p for p in db.query(Product).all()}
    computations: list[ProductRevenueComputation] = []

    for s in stock_items:
        prod = products.get(s.product_id) if s.product_id else None
        if prod is None:
            continue

        hourly_rate, demand_src = resolve_hourly_demand(db, prod)
        duration = (
            float(restocking_duration_override)
            if restocking_duration_override is not None
            else float(prod.restocking_duration_hours or app_settings.default_restocking_duration_hours)
        )
        reliable = s.stock_condition != StockCondition.VERIFICATION_REQUIRED
        rel_note = (
            None
            if reliable
            else "Stock condition marked Verification Required due to image quality or uncertain detection; revenue risk not finalized."
        )

        comp = calculate_product_revenue_risk(
            product_id=prod.id,
            product_name=prod.name,
            detected_quantity=s.detected_quantity,
            selling_price=float(prod.selling_price),
            cost_price=float(prod.cost_price) if prod.cost_price is not None else None,
            hourly_demand=hourly_rate,
            demand_source=demand_src,
            restocking_duration_hours=duration,
            is_reliable=reliable,
            reliability_note=rel_note,
            risk_thresholds=thresholds,
        )
        computations.append(comp)

    ranked = rank_revenue_computations(computations)
    total_rev = round(sum(c.potential_revenue_loss for c in ranked if c.is_reliable_estimate), 2)
    total_prof = round(
        sum(c.potential_profit_loss for c in ranked if c.is_reliable_estimate and c.potential_profit_loss is not None),
        2,
    )
    highest = next(
        (c.product_name for c in ranked if c.is_reliable_estimate and c.potential_revenue_loss > 0),
        None,
    )
    return ranked, total_rev, total_prof, highest
