from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator


# ─── Auth Schemas ──────────────────────────────────────────────
class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class UserResponse(BaseModel):
    id: int
    username: str
    email: str
    full_name: str
    role: str
    is_active: bool


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# ─── Model Registry & Category Schemas ─────────────────────────
class CategoryOut(BaseModel):
    id: int
    name: str
    slug: str
    description: str | None = None
    color_hex: str


class ModelRegistryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=128)
    model_key: str = Field(min_length=2, max_length=64)
    framework: str = Field(default="Ultralytics YOLOv8n", max_length=64)
    weights_path: str = Field(min_length=1, max_length=256)
    supported_classes: list[str] = Field(default_factory=list)
    model_type: str = Field(default="custom", pattern="^(custom|demo)$")
    notes: str | None = None


class ModelRegistryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=128)
    supported_classes: list[str] | None = None
    is_active: bool | None = None
    notes: str | None = None


class ModelRegistryOut(BaseModel):
    id: int
    name: str
    model_key: str
    framework: str
    weights_path: str
    supported_classes: list[str]
    model_type: str
    is_active: bool
    notes: str | None = None
    created_at: datetime


# ─── Product Schemas ───────────────────────────────────────────
class ProductBase(BaseModel):
    sku: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=1, max_length=128)
    category: str = Field(default="Beverages", max_length=64)
    image_url: str | None = Field(default=None, max_length=512)
    selling_price: float = Field(gt=0, description="Selling price in configured currency")
    cost_price: float | None = Field(default=None, ge=0)
    min_stock_threshold: int = Field(default=5, ge=1, le=500)
    target_stock_qty: int = Field(default=8, ge=1, le=1000)
    default_hourly_demand: float = Field(default=1.5, ge=0.0, le=1000.0)
    restocking_duration_hours: float = Field(default=5.0, ge=0.0, le=168.0)
    status: str = Field(default="active", pattern="^(active|archived)$")

    @field_validator("cost_price")
    @classmethod
    def validate_cost_not_excessive(cls, v: float | None) -> float | None:
        if v is not None and v < 0:
            raise ValueError("Cost price cannot be negative.")
        return v


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    sku: str | None = Field(default=None, min_length=2, max_length=64)
    name: str | None = Field(default=None, min_length=1, max_length=128)
    category: str | None = Field(default=None, max_length=64)
    image_url: str | None = Field(default=None, max_length=512)
    selling_price: float | None = Field(default=None, gt=0)
    cost_price: float | None = Field(default=None, ge=0)
    min_stock_threshold: int | None = Field(default=None, ge=1, le=500)
    target_stock_qty: int | None = Field(default=None, ge=1, le=1000)
    default_hourly_demand: float | None = Field(default=None, ge=0.0, le=1000.0)
    restocking_duration_hours: float | None = Field(default=None, ge=0.0, le=168.0)
    status: str | None = Field(default=None, pattern="^(active|archived)$")


class ProductOut(ProductBase):
    id: int
    is_model_supported: bool
    derived_hourly_demand: float | None = None
    sales_record_count: int = 0
    assigned_shelves: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


# ─── Shelf & Assignment Schemas ────────────────────────────────
class ShelfAssignmentItem(BaseModel):
    product_id: int
    target_quantity: int = Field(default=8, ge=1, le=1000)
    min_threshold: int = Field(default=5, ge=1, le=500)


class ShelfAssignedProductOut(BaseModel):
    assignment_id: int
    product_id: int
    sku: str
    product_name: str
    category: str
    selling_price: float
    cost_price: float | None = None
    target_quantity: int
    min_threshold: int
    hourly_demand: float
    restocking_duration_hours: float
    is_model_supported: bool


class ShelfCreate(BaseModel):
    shelf_code: str = Field(min_length=2, max_length=24)
    name: str = Field(min_length=2, max_length=128)
    category_name: str = Field(min_length=2, max_length=64)
    aisle_zone: str = Field(default="Main Supermarket Floor", max_length=64)
    floor_row: int = Field(default=1, ge=1, le=20)
    floor_col: int = Field(default=1, ge=1, le=20)
    model_id: int | None = None
    product_ids: list[int] = Field(default_factory=list)


class ShelfUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=128)
    category_name: str | None = Field(default=None, min_length=2, max_length=64)
    aisle_zone: str | None = Field(default=None, max_length=64)
    floor_row: int | None = Field(default=None, ge=1, le=20)
    floor_col: int | None = Field(default=None, ge=1, le=20)
    model_id: int | None = None
    ai_supported: bool | None = None
    status: str | None = Field(default=None, pattern="^(active|archived)$")


class ShelfSummaryOut(BaseModel):
    id: int
    shelf_code: str
    name: str
    category_name: str
    aisle_zone: str
    floor_row: int
    floor_col: int
    model_id: int | None = None
    model_name: str | None = None
    ai_supported: bool
    supported_classes: list[str] = Field(default_factory=list)
    status: str
    assigned_product_count: int
    target_stock_total: int
    detected_stock_total: int
    availability_pct: float | None = None
    health_status: str  # Healthy | Low Stock | Critical | Not Inspected | Verification Required
    status_color: str   # green | amber | red | gray | purple
    estimated_revenue_loss: float
    highest_risk_product: str | None = None
    restocking_priority: int | None = None
    last_inspection_id: int | None = None
    last_inspection_code: str | None = None
    last_inspection_type: str | None = None
    last_inspected_at: datetime | None = None
    last_image_url: str | None = None
    is_demo_seed: bool = False


class ShelfDetailOut(ShelfSummaryOut):
    assigned_products: list[ShelfAssignedProductOut]
    latest_inspection: Optional["InspectionDetailOut"] = None
    inspection_history: list["InspectionSummaryOut"] = Field(default_factory=list)


# ─── Manual Stock Audit Schema ─────────────────────────────────
class ManualAuditCountItem(BaseModel):
    product_id: int
    verified_quantity: int = Field(ge=0, le=5000)


class ManualAuditRequest(BaseModel):
    shelf_code: str
    restocking_duration_hours: float | None = Field(default=None, ge=1.0, le=48.0)
    notes: str | None = None
    items: list[ManualAuditCountItem]


# ─── Detection, Stock & Revenue Schemas ────────────────────────
class DetectionOut(BaseModel):
    id: int | None = None
    detected_label: str
    yolo_raw_label: str
    confidence: float
    bbox_x1: int
    bbox_y1: int
    bbox_x2: int
    bbox_y2: int
    hsv_refined: bool


class StockAnalysisOut(BaseModel):
    id: int | None = None
    shelf_id: int | None = None
    product_id: int | None = None
    product_name: str
    detected_quantity: int
    target_quantity: int
    min_threshold: int
    shortage_quantity: int
    availability_pct: float
    avg_confidence: float | None = None
    stock_condition: str
    recommended_restock_qty: int
    recommendation_text: str


class RevenueEstimateOut(BaseModel):
    id: int | None = None
    shelf_id: int | None = None
    product_id: int | None = None
    product_name: str
    detected_quantity: int
    selling_price_snapshot: float
    cost_price_snapshot: float | None = None
    hourly_demand_snapshot: float
    demand_source: str
    restocking_duration_hours: float
    expected_demand: float
    unmet_demand: float
    potential_revenue_loss: float
    potential_profit_loss: float | None = None
    protected_revenue_estimate: float
    risk_level: str
    priority_rank: int
    is_reliable_estimate: bool
    reliability_note: str | None = None


class RestockingTaskOut(BaseModel):
    id: int
    inspection_id: int
    shelf_id: int | None = None
    shelf_code: str
    product_id: int | None = None
    product_name: str
    priority_rank: int
    shortage_quantity: int
    recommended_quantity: int
    revenue_at_risk: float
    risk_level: str
    recommendation_message: str
    status: str
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class RestockingTaskPatch(BaseModel):
    status: str = Field(pattern="^(pending|in_progress|completed)$")


class AlertOut(BaseModel):
    id: int
    inspection_id: int
    shelf_id: int | None = None
    shelf_code: str
    product_id: int | None = None
    product_name: str | None = None
    severity: str
    alert_type: str
    title: str
    message: str
    is_resolved: bool
    created_at: datetime


class InspectionSummaryOut(BaseModel):
    id: int
    inspection_code: str
    shelf_id: int | None = None
    shelf_code: str
    shelf_name: str
    inspection_type: str
    source_type: str
    original_filename: str
    original_image_url: str
    preprocessed_image_url: str
    annotated_image_url: str
    image_width: int
    image_height: int
    file_size_kb: float
    brightness_score: float
    sharpness_score: float
    image_quality_status: str
    image_quality_warnings: list[str]
    model_mode: str
    model_name: str
    confidence_threshold: float
    iou_threshold: float
    preprocessing_enabled: bool
    hsv_refinement_enabled: bool
    total_detected_items: int
    avg_confidence: float
    overall_availability_pct: float
    shelf_health_status: str
    total_revenue_at_risk: float
    total_profit_at_risk: float
    highest_risk_product: str | None = None
    currency: str
    is_demo_seed: bool
    notes: str | None = None
    created_at: datetime


class InspectionDetailOut(InspectionSummaryOut):
    detections: list[DetectionOut]
    stock_results: list[StockAnalysisOut]
    revenue_estimates: list[RevenueEstimateOut]
    restocking_tasks: list[RestockingTaskOut]
    alerts: list[AlertOut]
    inventory_scope_note: str = (
        "Detected quantities reflect visible front-facing shelf stock only, not total store or warehouse inventory."
    )


class InspectionListOut(BaseModel):
    items: list[InspectionSummaryOut]
    total: int
    page: int
    page_size: int


# ─── Revenue Calculator & Scenario Schemas ─────────────────────
class RevenueInputItem(BaseModel):
    product_id: int | None = None
    product_name: str
    detected_quantity: int = Field(ge=0)
    selling_price: float = Field(gt=0)
    cost_price: float | None = Field(default=None, ge=0)
    hourly_demand: float = Field(ge=0.0)
    demand_source: str = Field(default="manual_config")
    is_reliable: bool = Field(default=True)
    reliability_note: str | None = None


class RevenueCalculateRequest(BaseModel):
    restocking_duration_hours: float = Field(ge=0.0, le=168.0)
    items: list[RevenueInputItem]


class RevenueCalculateResponse(BaseModel):
    restocking_duration_hours: float
    total_estimated_revenue_loss: float
    total_estimated_profit_loss: float
    total_unmet_demand: float
    total_protected_revenue: float
    highest_risk_product: str | None = None
    currency_symbol: str
    disclaimer: str
    items: list[RevenueEstimateOut]


class RevenueScenarioRequest(BaseModel):
    durations: list[float] = Field(default=[1, 2, 4, 5, 8, 12, 24, 48])
    items: list[RevenueInputItem] | None = None


class ScenarioPoint(BaseModel):
    duration_hours: float
    total_revenue_loss: float
    total_profit_loss: float
    total_unmet_demand: float
    highest_risk_product: str | None = None
    breakdown: dict[str, float]


class RevenueScenarioResponse(BaseModel):
    currency_symbol: str
    scenarios: list[ScenarioPoint]


# ─── Sales History Schemas ─────────────────────────────────────
class SalesRecordCreate(BaseModel):
    product_id: int
    recorded_date: datetime | None = None
    units_sold: float = Field(ge=0)
    hours_observed: float = Field(gt=0, le=744)
    notes: str | None = Field(default=None, max_length=256)


class SalesRecordOut(BaseModel):
    id: int
    product_id: int
    product_name: str
    recorded_date: datetime
    units_sold: float
    hours_observed: float
    derived_hourly_rate: float
    source: str
    notes: str | None = None


# ─── Store-Wide Dashboard & Settings Schemas ───────────────────
class CategoryDistPoint(BaseModel):
    category: str
    shelf_count: int
    product_count: int
    revenue_at_risk: float


class StoreDashboardSummaryOut(BaseModel):
    store_name: str
    store_location: str
    total_shelves: int
    inspected_shelves: int
    healthy_shelves: int
    low_stock_shelves: int
    critical_shelves: int
    uninspected_shelves: int
    verification_shelves: int
    total_monitored_products: int
    total_detected_products: int
    store_availability_pct: float
    total_estimated_revenue_at_risk: float
    total_estimated_profit_at_risk: float
    highest_risk_shelf: str | None = None
    highest_risk_product: str | None = None
    total_completed_inspections: int
    shelves: list[ShelfSummaryOut]
    category_distribution: list[CategoryDistPoint]
    stock_breakdown: list[StockAnalysisOut]
    revenue_breakdown: list[RevenueEstimateOut]
    recent_alerts: list[AlertOut]
    priority_tasks: list[RestockingTaskOut]
    recent_inspections: list[InspectionSummaryOut]
    currency_symbol: str


class TrendPoint(BaseModel):
    inspection_code: str
    shelf_code: str
    timestamp: datetime
    total_detected_items: int
    overall_availability_pct: float
    total_revenue_at_risk: float
    is_demo_seed: bool


class DashboardTrendsOut(BaseModel):
    points: list[TrendPoint]


class AppSettingsOut(BaseModel):
    confidence_threshold: float
    iou_threshold: float
    preprocessing_enabled: bool
    hsv_refinement_enabled: bool
    default_min_stock_threshold: int
    default_target_stock_qty: int
    default_restocking_duration_hours: float
    risk_low_max: float
    risk_medium_max: float
    risk_high_max: float
    currency_code: str
    currency_symbol: str
    theme_mode: str


class AppSettingsUpdate(BaseModel):
    confidence_threshold: float | None = Field(default=None, ge=0.05, le=0.95)
    iou_threshold: float | None = Field(default=None, ge=0.10, le=0.90)
    preprocessing_enabled: bool | None = None
    hsv_refinement_enabled: bool | None = None
    default_min_stock_threshold: int | None = Field(default=None, ge=1, le=500)
    default_target_stock_qty: int | None = Field(default=None, ge=1, le=1000)
    default_restocking_duration_hours: float | None = Field(default=None, ge=1.0, le=48.0)
    risk_low_max: float | None = Field(default=None, ge=0.0)
    risk_medium_max: float | None = Field(default=None, gt=0.0)
    risk_high_max: float | None = Field(default=None, gt=0.0)
    currency_code: str | None = Field(default=None, min_length=3, max_length=8)
    currency_symbol: str | None = Field(default=None, min_length=1, max_length=8)
    theme_mode: str | None = Field(default=None, pattern="^(light|dark)$")
