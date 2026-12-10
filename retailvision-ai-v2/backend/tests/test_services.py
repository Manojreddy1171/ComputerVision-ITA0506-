from types import SimpleNamespace

import cv2
import numpy as np
import pytest

from app.services.detection import filter_and_deduplicate_boxes
from app.services.preprocessing import (
    analyze_image_quality,
    run_preprocessing_pipeline,
    validate_image_extension,
)
from app.services.revenue_analysis import (
    calculate_product_revenue_risk,
    rank_revenue_computations,
)
from app.services.stock_analysis import (
    StockCondition,
    classify_product_condition,
    evaluate_manual_shelf_audit,
    evaluate_shelf_stock,
)


def _make_jpg_bytes(width: int = 800, height: int = 600, brightness: int = 130, noise: bool = True) -> bytes:
    img = np.full((height, width, 3), brightness, dtype=np.uint8)
    if noise:
        # Draw crisp shelf bars, bottles, and label text so texture/sharpness matches real shelves
        cv2.rectangle(img, (40, 410), (width - 40, 428), (90, 90, 90), -1)
        for x, col, txt in [(100, (20, 20, 210), "COKE"), (260, (210, 80, 20), "PEPSI"), (420, (30, 180, 40), "SPRITE")]:
            cv2.rectangle(img, (x, 120), (x + 110, 410), col, -1)
            cv2.rectangle(img, (x + 10, 200), (x + 100, 290), (255, 255, 255), -1)
            cv2.putText(img, txt, (x + 16, 255), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (15, 15, 15), 2)
    ok, buf = cv2.imencode(".jpg", img)
    assert ok
    return buf.tobytes()


def test_image_validation_formats():
    assert validate_image_extension("shelf.jpg") == "jpg"
    assert validate_image_extension("shelf.JPEG") == "jpeg"
    assert validate_image_extension("shelf.png") == "png"
    assert validate_image_extension("shelf.webp") == "webp"

    with pytest.raises(ValueError):
        validate_image_extension("shelf.gif")
    with pytest.raises(ValueError):
        validate_image_extension("no_extension")


def test_preprocessing_pipeline_valid_and_invalid():
    raw = _make_jpg_bytes(1600, 1200)
    res = run_preprocessing_pipeline(raw, "shelf_photo.jpg", preprocessing_enabled=True)
    # Proportional resize max 1280
    assert res.width <= 1280
    assert res.height <= 1280
    assert res.processed_bgr.shape == res.original_bgr.shape
    assert res.quality_status == "good"

    # Empty bytes
    with pytest.raises(ValueError):
        run_preprocessing_pipeline(b"", "empty.jpg")

    # Too small dimensions
    tiny = _make_jpg_bytes(80, 80)
    with pytest.raises(ValueError):
        run_preprocessing_pipeline(tiny, "tiny.jpg")


def test_image_quality_warnings_dark_and_blurry():
    dark_blur = np.full((500, 500, 3), 15, dtype=np.uint8)
    b, s, status, warnings = analyze_image_quality(dark_blur)
    assert b < 25.0
    assert s < 15.0
    assert status == "poor"
    assert len(warnings) >= 2


def test_duplicate_detection_removal_and_hsv_refinement():
    img = np.full((640, 640, 3), 235, dtype=np.uint8)
    # Draw 1 red Coke bottle and 1 blue Pepsi bottle
    cv2.rectangle(img, (60, 150), (120, 300), (20, 20, 220), -1)
    cv2.rectangle(img, (200, 150), (260, 300), (220, 80, 20), -1)

    raw_boxes = [
        # Duplicate overlapping detections on first bottle
        {"class_id": 0, "class_name": "Coke", "confidence": 0.92, "bbox": (60, 150, 120, 300)},
        {"class_id": 1, "class_name": "Pepsi", "confidence": 0.45, "bbox": (62, 152, 118, 298)},
        # Enclosing multi-bottle spanning box
        {"class_id": 0, "class_name": "Coke", "confidence": 0.75, "bbox": (55, 145, 265, 305)},
        # Second bottle mislabeled as Coke by YOLO -> should refine to Pepsi via HSV
        {"class_id": 0, "class_name": "Coke", "confidence": 0.88, "bbox": (200, 150, 260, 300)},
    ]

    filtered = filter_and_deduplicate_boxes(
        raw_boxes=raw_boxes,
        img_bgr=img,
        is_custom=True,
        hsv_refinement_enabled=True,
        class_names={0: "Coke", 1: "Pepsi", 2: "Sprite"},
    )
    assert len(filtered) == 2
    labels = sorted(d.class_name for d in filtered)
    assert labels == ["Coke", "Pepsi"]


def test_stock_classification_and_missing_products():
    assert classify_product_condition(5, 5, "good", 0.8, "custom") == StockCondition.AVAILABLE
    assert classify_product_condition(3, 5, "good", 0.8, "custom") == StockCondition.LOW_STOCK
    assert classify_product_condition(0, 5, "good", None, "custom") == StockCondition.OUT_OF_STOCK
    assert classify_product_condition(0, 5, "poor", None, "custom") == StockCondition.VERIFICATION_REQUIRED
    assert classify_product_condition(0, 5, "warning", None, "custom") == StockCondition.VERIFICATION_REQUIRED
    assert classify_product_condition(5, 5, "good", 0.8, "demo") == StockCondition.VERIFICATION_REQUIRED

    products = [
        SimpleNamespace(id=1, name="Coke", min_stock_threshold=5, target_stock_qty=8, is_model_supported=True, status="active"),
        SimpleNamespace(id=2, name="Pepsi", min_stock_threshold=5, target_stock_qty=8, is_model_supported=True, status="active"),
        SimpleNamespace(id=3, name="Sprite", min_stock_threshold=5, target_stock_qty=8, is_model_supported=True, status="active"),
    ]
    agg = {"Coke": {"count": 6, "avg_conf": 0.85}, "Sprite": {"count": 2, "avg_conf": 0.78}}
    summary = evaluate_shelf_stock(agg, products, image_quality_status="good", model_mode="custom")
    by_name = {i.product_name: i for i in summary.items}
    assert by_name["Coke"].stock_condition == StockCondition.AVAILABLE
    assert by_name["Sprite"].stock_condition == StockCondition.LOW_STOCK
    assert by_name["Pepsi"].stock_condition == StockCondition.OUT_OF_STOCK
    assert by_name["Pepsi"].detected_quantity == 0


def test_revenue_scenarios_and_ranking():
    # Prompt example: Coke(2, 40, 2/hr, 5h)=320, Pepsi(0, 35, 1.6/hr, 5h)=280, Sprite(3, 40, 1/hr, 5h)=80 -> 680
    coke = calculate_product_revenue_risk(1, "Coke", 2, 40.0, 28.0, 2.0, "manual_config", 5.0)
    pepsi = calculate_product_revenue_risk(2, "Pepsi", 0, 35.0, 24.0, 1.6, "manual_config", 5.0)
    sprite = calculate_product_revenue_risk(3, "Sprite", 3, 40.0, 27.0, 1.0, "manual_config", 5.0)

    assert coke.potential_revenue_loss == 320.0
    assert pepsi.potential_revenue_loss == 280.0
    assert sprite.potential_revenue_loss == 80.0
    ranked = rank_revenue_computations([sprite, pepsi, coke])
    assert [r.product_name for r in ranked] == ["Coke", "Pepsi", "Sprite"]
    assert round(sum(r.potential_revenue_loss for r in ranked), 2) == 680.0

    # Zero detected stock
    zero_stock = calculate_product_revenue_risk(1, "Pepsi", 0, 35.0, 24.0, 2.0, "manual_config", 4.0)
    assert zero_stock.unmet_demand == 8.0
    assert zero_stock.potential_revenue_loss == 280.0

    # Sufficient available stock -> 0 unmet demand
    full_stock = calculate_product_revenue_risk(1, "Coke", 20, 40.0, 28.0, 2.0, "manual_config", 5.0)
    assert full_stock.unmet_demand == 0.0
    assert full_stock.potential_revenue_loss == 0.0

    # Zero demand -> 0 loss
    zero_demand = calculate_product_revenue_risk(1, "Sprite", 0, 40.0, 27.0, 0.0, "manual_config", 5.0)
    assert zero_demand.potential_revenue_loss == 0.0

    # Zero restocking duration -> 0 loss
    zero_dur = calculate_product_revenue_risk(1, "Sprite", 0, 40.0, 27.0, 2.0, "manual_config", 0.0)
    assert zero_dur.potential_revenue_loss == 0.0

    # Unreliable detection -> flagged & 0 confirmed loss
    unreliable = calculate_product_revenue_risk(1, "Coke", 0, 40.0, 28.0, 2.0, "manual_config", 5.0, is_reliable=False)
    assert not unreliable.is_reliable_estimate
    assert unreliable.potential_revenue_loss == 0.0

    # Invalid financial inputs raise ValueError
    with pytest.raises(ValueError):
        calculate_product_revenue_risk(1, "Coke", 2, 0.0, 10.0, 1.0, "manual_config", 5.0)
    with pytest.raises(ValueError):
        calculate_product_revenue_risk(1, "Coke", 2, 40.0, -5.0, 1.0, "manual_config", 5.0)
    with pytest.raises(ValueError):
        calculate_product_revenue_risk(1, "Coke", 2, 40.0, 10.0, -1.0, "manual_config", 5.0)


def test_manual_shelf_audit_evaluation():
    dairy = SimpleNamespace(id=10, name="Whole Milk (1 Gallon)")
    eggs = SimpleNamespace(id=11, name="Large Brown Eggs (12-Count)")
    res = evaluate_manual_shelf_audit([(dairy, 2, 12, 6), (eggs, 10, 16, 8)], shelf_code="A5")
    assert res.shelf_health_status == "Low Stock"
    by_name = {i.product_name: i for i in res.items}
    assert by_name["Whole Milk (1 Gallon)"].stock_condition == StockCondition.LOW_STOCK
    assert by_name["Whole Milk (1 Gallon)"].recommended_restock_qty == 10
    assert by_name["Large Brown Eggs (12-Count)"].stock_condition == StockCondition.AVAILABLE
