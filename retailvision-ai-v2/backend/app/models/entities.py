from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(128), nullable=False)
    role: Mapped[str] = mapped_column(String(32), default="admin", nullable=False)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Store(Base):
    __tablename__ = "stores"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    store_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    location: Mapped[str] = mapped_column(String(160), default="Flagship Supermarket Branch", nullable=False)
    currency_code: Mapped[str] = mapped_column(String(8), default="INR", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    shelves: Mapped[list["Shelf"]] = relationship(back_populates="store", cascade="all, delete-orphan")


class ProductCategory(Base):
    __tablename__ = "product_categories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(String(256), nullable=True)
    color_hex: Mapped[str] = mapped_column(String(16), default="#4F46E5", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ModelRegistry(Base):
    __tablename__ = "model_registry"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    model_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    framework: Mapped[str] = mapped_column(String(64), default="Ultralytics YOLOv8n", nullable=False)
    weights_path: Mapped[str] = mapped_column(String(256), nullable=False)
    supported_classes_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    model_type: Mapped[str] = mapped_column(String(24), default="custom", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Shelf(Base):
    __tablename__ = "shelves"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id", ondelete="CASCADE"), nullable=False, index=True)
    shelf_code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("product_categories.id", ondelete="SET NULL"), nullable=True
    )
    category_name: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    aisle_zone: Mapped[str] = mapped_column(String(64), default="Main Floor", nullable=False)
    floor_row: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    floor_col: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    model_id: Mapped[int | None] = mapped_column(ForeignKey("model_registry.id", ondelete="SET NULL"), nullable=True)
    ai_supported: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    default_image_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="active", nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    store: Mapped["Store"] = relationship(back_populates="shelves")
    assignments: Mapped[list["ShelfProductAssignment"]] = relationship(
        back_populates="shelf", cascade="all, delete-orphan"
    )
    inspections: Mapped[list["ShelfInspection"]] = relationship(back_populates="shelf")


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    sku: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("product_categories.id", ondelete="SET NULL"), nullable=True
    )
    category: Mapped[str] = mapped_column(String(64), default="Beverages", nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    selling_price: Mapped[float] = mapped_column(Float, nullable=False)
    cost_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    min_stock_threshold: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    target_stock_qty: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    default_hourly_demand: Mapped[float] = mapped_column(Float, default=1.5, nullable=False)
    restocking_duration_hours: Mapped[float] = mapped_column(Float, default=5.0, nullable=False)
    is_model_supported: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="active", nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    sales_records: Mapped[list["SalesHistory"]] = relationship(back_populates="product", cascade="all, delete-orphan")
    shelf_assignments: Mapped[list["ShelfProductAssignment"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )


class ShelfProductAssignment(Base):
    __tablename__ = "shelf_product_assignments"
    __table_args__ = (UniqueConstraint("shelf_id", "product_id", name="uq_shelf_product"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    shelf_id: Mapped[int] = mapped_column(ForeignKey("shelves.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    target_quantity: Mapped[int] = mapped_column(Integer, default=8, nullable=False)
    min_threshold: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    shelf: Mapped["Shelf"] = relationship(back_populates="assignments")
    product: Mapped["Product"] = relationship(back_populates="shelf_assignments")


class ShelfInspection(Base):
    __tablename__ = "shelf_inspections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    inspection_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    shelf_id: Mapped[int | None] = mapped_column(
        ForeignKey("shelves.id", ondelete="SET NULL"), nullable=True, index=True
    )
    shelf_code: Mapped[str] = mapped_column(String(24), default="A3", nullable=False, index=True)
    shelf_name: Mapped[str] = mapped_column(String(128), default="Soft Drinks", nullable=False)
    inspection_type: Mapped[str] = mapped_column(String(24), default="ai_yolo", nullable=False)

    source_type: Mapped[str] = mapped_column(String(32), default="upload", nullable=False)
    original_filename: Mapped[str] = mapped_column(String(256), nullable=False)
    original_image_path: Mapped[str] = mapped_column(String(512), nullable=False)
    preprocessed_image_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    annotated_image_path: Mapped[str] = mapped_column(String(512), nullable=False)
    image_width: Mapped[int] = mapped_column(Integer, nullable=False)
    image_height: Mapped[int] = mapped_column(Integer, nullable=False)
    file_size_kb: Mapped[float] = mapped_column(Float, nullable=False)
    brightness_score: Mapped[float] = mapped_column(Float, nullable=False)
    sharpness_score: Mapped[float] = mapped_column(Float, nullable=False)
    image_quality_status: Mapped[str] = mapped_column(String(24), default="good", nullable=False)
    image_quality_warnings: Mapped[str] = mapped_column(Text, default="[]", nullable=False)

    model_mode: Mapped[str] = mapped_column(String(24), default="custom", nullable=False)
    model_name: Mapped[str] = mapped_column(String(128), nullable=False)
    confidence_threshold: Mapped[float] = mapped_column(Float, default=0.25, nullable=False)
    iou_threshold: Mapped[float] = mapped_column(Float, default=0.45, nullable=False)
    preprocessing_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    hsv_refinement_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    total_detected_items: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    avg_confidence: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    overall_availability_pct: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    shelf_health_status: Mapped[str] = mapped_column(String(32), default="Healthy", nullable=False)
    total_revenue_at_risk: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_profit_at_risk: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    highest_risk_product: Mapped[str | None] = mapped_column(String(128), nullable=True)
    currency: Mapped[str] = mapped_column(String(8), default="INR", nullable=False)
    is_demo_seed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    shelf: Mapped["Shelf | None"] = relationship(back_populates="inspections")
    detections: Mapped[list["ProductDetection"]] = relationship(
        back_populates="inspection", cascade="all, delete-orphan"
    )
    stock_results: Mapped[list["StockAnalysisResult"]] = relationship(
        back_populates="inspection", cascade="all, delete-orphan"
    )
    revenue_estimates: Mapped[list["RevenueEstimate"]] = relationship(
        back_populates="inspection", cascade="all, delete-orphan"
    )
    restocking_tasks: Mapped[list["RestockingTask"]] = relationship(
        back_populates="inspection", cascade="all, delete-orphan"
    )
    alerts: Mapped[list["Alert"]] = relationship(back_populates="inspection", cascade="all, delete-orphan")


class ProductDetection(Base):
    __tablename__ = "product_detections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    inspection_id: Mapped[int] = mapped_column(
        ForeignKey("shelf_inspections.id", ondelete="CASCADE"), nullable=False, index=True
    )
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    detected_label: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    yolo_raw_label: Mapped[str] = mapped_column(String(64), nullable=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    bbox_x1: Mapped[int] = mapped_column(Integer, nullable=False)
    bbox_y1: Mapped[int] = mapped_column(Integer, nullable=False)
    bbox_x2: Mapped[int] = mapped_column(Integer, nullable=False)
    bbox_y2: Mapped[int] = mapped_column(Integer, nullable=False)
    hsv_refined: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    inspection: Mapped["ShelfInspection"] = relationship(back_populates="detections")


class StockAnalysisResult(Base):
    __tablename__ = "stock_analysis_results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    inspection_id: Mapped[int] = mapped_column(
        ForeignKey("shelf_inspections.id", ondelete="CASCADE"), nullable=False, index=True
    )
    shelf_id: Mapped[int | None] = mapped_column(ForeignKey("shelves.id", ondelete="SET NULL"), nullable=True, index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    product_name: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    detected_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    target_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    min_threshold: Mapped[int] = mapped_column(Integer, nullable=False)
    shortage_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    availability_pct: Mapped[float] = mapped_column(Float, nullable=False)
    avg_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    stock_condition: Mapped[str] = mapped_column(String(32), nullable=False)
    recommended_restock_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    recommendation_text: Mapped[str] = mapped_column(Text, nullable=False)

    inspection: Mapped["ShelfInspection"] = relationship(back_populates="stock_results")


class SalesHistory(Base):
    __tablename__ = "sales_history"
    __table_args__ = (Index("ix_sales_product_date", "product_id", "recorded_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    recorded_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    units_sold: Mapped[float] = mapped_column(Float, nullable=False)
    hours_observed: Mapped[float] = mapped_column(Float, default=8.0, nullable=False)
    derived_hourly_rate: Mapped[float] = mapped_column(Float, nullable=False)
    source: Mapped[str] = mapped_column(String(32), default="manual", nullable=False)
    notes: Mapped[str | None] = mapped_column(String(256), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    product: Mapped["Product"] = relationship(back_populates="sales_records")


class RevenueEstimate(Base):
    __tablename__ = "revenue_estimates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    inspection_id: Mapped[int] = mapped_column(
        ForeignKey("shelf_inspections.id", ondelete="CASCADE"), nullable=False, index=True
    )
    shelf_id: Mapped[int | None] = mapped_column(ForeignKey("shelves.id", ondelete="SET NULL"), nullable=True, index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    product_name: Mapped[str] = mapped_column(String(128), nullable=False)
    detected_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    selling_price_snapshot: Mapped[float] = mapped_column(Float, nullable=False)
    cost_price_snapshot: Mapped[float | None] = mapped_column(Float, nullable=True)
    hourly_demand_snapshot: Mapped[float] = mapped_column(Float, nullable=False)
    demand_source: Mapped[str] = mapped_column(String(32), default="manual_config", nullable=False)
    restocking_duration_hours: Mapped[float] = mapped_column(Float, nullable=False)
    expected_demand: Mapped[float] = mapped_column(Float, nullable=False)
    unmet_demand: Mapped[float] = mapped_column(Float, nullable=False)
    potential_revenue_loss: Mapped[float] = mapped_column(Float, nullable=False)
    potential_profit_loss: Mapped[float | None] = mapped_column(Float, nullable=True)
    protected_revenue_estimate: Mapped[float] = mapped_column(Float, nullable=False)
    risk_level: Mapped[str] = mapped_column(String(24), nullable=False)
    priority_rank: Mapped[int] = mapped_column(Integer, nullable=False)
    is_reliable_estimate: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    reliability_note: Mapped[str | None] = mapped_column(String(256), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    inspection: Mapped["ShelfInspection"] = relationship(back_populates="revenue_estimates")


class RestockingTask(Base):
    __tablename__ = "restocking_tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    inspection_id: Mapped[int] = mapped_column(
        ForeignKey("shelf_inspections.id", ondelete="CASCADE"), nullable=False, index=True
    )
    shelf_id: Mapped[int | None] = mapped_column(ForeignKey("shelves.id", ondelete="SET NULL"), nullable=True, index=True)
    shelf_code: Mapped[str] = mapped_column(String(24), default="A3", nullable=False, index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    product_name: Mapped[str] = mapped_column(String(128), nullable=False)
    priority_rank: Mapped[int] = mapped_column(Integer, nullable=False)
    shortage_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    recommended_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    revenue_at_risk: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    risk_level: Mapped[str] = mapped_column(String(24), default="low", nullable=False)
    recommendation_message: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False, index=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    inspection: Mapped["ShelfInspection"] = relationship(back_populates="restocking_tasks")


class Alert(Base):
    __tablename__ = "alerts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    inspection_id: Mapped[int] = mapped_column(
        ForeignKey("shelf_inspections.id", ondelete="CASCADE"), nullable=False, index=True
    )
    shelf_id: Mapped[int | None] = mapped_column(ForeignKey("shelves.id", ondelete="SET NULL"), nullable=True, index=True)
    shelf_code: Mapped[str] = mapped_column(String(24), default="A3", nullable=False, index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    product_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    severity: Mapped[str] = mapped_column(String(24), default="warning", nullable=False)
    alert_type: Mapped[str] = mapped_column(String(32), default="low_stock", nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_resolved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    inspection: Mapped["ShelfInspection"] = relationship(back_populates="alerts")


class AppSettings(Base):
    __tablename__ = "app_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    confidence_threshold: Mapped[float] = mapped_column(Float, default=0.25, nullable=False)
    iou_threshold: Mapped[float] = mapped_column(Float, default=0.45, nullable=False)
    preprocessing_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    hsv_refinement_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    default_min_stock_threshold: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    default_target_stock_qty: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    default_restocking_duration_hours: Mapped[float] = mapped_column(Float, default=5.0, nullable=False)
    risk_low_max: Mapped[float] = mapped_column(Float, default=100.0, nullable=False)
    risk_medium_max: Mapped[float] = mapped_column(Float, default=300.0, nullable=False)
    risk_high_max: Mapped[float] = mapped_column(Float, default=600.0, nullable=False)
    currency_code: Mapped[str] = mapped_column(String(8), default="INR", nullable=False)
    currency_symbol: Mapped[str] = mapped_column(String(8), default="₹", nullable=False)
    theme_mode: Mapped[str] = mapped_column(String(16), default="light", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )
