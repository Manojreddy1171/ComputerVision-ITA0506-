from dataclasses import dataclass
from functools import lru_cache

import cv2
import numpy as np
from ultralytics import YOLO

from app.core.config import settings
from app.core.logging_config import logger

BRAND_COLORS: dict[str, tuple[int, int, int]] = {
    "Coke": (34, 34, 220),     # Vibrant Red (BGR)
    "Pepsi": (220, 110, 24),   # Royal Blue (BGR)
    "Sprite": (40, 180, 48),   # Vibrant Green (BGR)
}

FALLBACK_PALETTE = [
    (52, 168, 83),
    (66, 133, 244),
    (251, 188, 4),
    (234, 67, 53),
    (154, 52, 168),
    (0, 172, 193),
]

DEMO_RETAIL_CLASSES = ["bottle", "cup"]


@dataclass
class DetectionItem:
    class_id: int
    class_name: str
    yolo_raw_label: str
    confidence: float
    bbox: tuple[int, int, int, int]
    hsv_refined: bool = False


@dataclass
class DetectionOutput:
    model_mode: str        # "custom" | "demo"
    model_name: str
    supported_classes: list[str]
    detections: list[DetectionItem]
    aggregated: dict[str, dict]
    avg_confidence: float


@lru_cache(maxsize=1)
def get_yolo_model() -> YOLO:
    """Load and cache the YOLO model (custom best.pt if present, else yolov8n.pt demo)."""
    if settings.model_file_path.exists():
        logger.info("Loading custom YOLO weights from %s", settings.model_file_path)
        model = YOLO(str(settings.model_file_path))
        model._rv_mode = "custom"
        model._rv_name = "Custom Retail YOLOv8n (models/best.pt)"
    elif settings.fallback_model_file_path.exists():
        logger.warning("Custom weights not found; loading fallback COCO weights from %s", settings.fallback_model_file_path)
        model = YOLO(str(settings.fallback_model_file_path))
        model._rv_mode = "demo"
        model._rv_name = "COCO Fallback YOLOv8n (yolov8n.pt)"
    else:
        logger.warning("No local weights found; loading yolov8n.pt fallback.")
        model = YOLO("yolov8n.pt")
        model._rv_mode = "demo"
        model._rv_name = "COCO Fallback YOLOv8n (yolov8n.pt)"
    return model


def get_model_metadata() -> dict:
    """Return active model metadata without exposing sensitive filesystem internals."""
    model = get_yolo_model()
    mode = getattr(model, "_rv_mode", "demo")
    name = getattr(model, "_rv_name", "YOLOv8n")
    classes = list(model.names.values()) if mode == "custom" and hasattr(model, "names") else DEMO_RETAIL_CLASSES
    return {
        "model_mode": mode,
        "model_name": name,
        "supported_classes": classes,
    }


def compute_iou(b1: tuple[int, int, int, int], b2: tuple[int, int, int, int]) -> float:
    x1, y1 = max(b1[0], b2[0]), max(b1[1], b2[1])
    x2, y2 = min(b1[2], b2[2]), min(b1[3], b2[3])
    inter = max(0, x2 - x1) * max(0, y2 - y1)
    a1 = max(0, b1[2] - b1[0]) * max(0, b1[3] - b1[1])
    a2 = max(0, b2[2] - b2[0]) * max(0, b2[3] - b2[1])
    union = a1 + a2 - inter
    return inter / union if union > 0 else 0.0


def compute_iomin(b1: tuple[int, int, int, int], b2: tuple[int, int, int, int]) -> float:
    x1, y1 = max(b1[0], b2[0]), max(b1[1], b2[1])
    x2, y2 = min(b1[2], b2[2]), min(b1[3], b2[3])
    inter = max(0, x2 - x1) * max(0, y2 - y1)
    a1 = max(1, (b1[2] - b1[0]) * (b1[3] - b1[1]))
    a2 = max(1, (b2[2] - b2[0]) * (b2[3] - b2[1]))
    return inter / min(a1, a2)


def _has_brand_color_presence(crop_bgr: np.ndarray, min_ratio: float = 0.22) -> bool:
    """Filter out neutral empty shelves, aisle floors, and shopping-cart background regions."""
    if crop_bgr is None or crop_bgr.size == 0:
        return False
    hsv = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2HSV)
    h, s, v = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    colored = (s > 40) & (v > 30)
    red_px = np.sum(((h <= 14) | (h >= 165)) & colored)
    green_px = np.sum((h >= 35) & (h <= 85) & colored)
    blue_px = np.sum((h >= 90) & (h <= 140) & colored)
    total = max(crop_bgr.shape[0] * crop_bgr.shape[1], 1)
    return (max(red_px, green_px, blue_px) / total) >= min_ratio


def _covered_fraction(box: tuple[int, int, int, int], kept_boxes: list[tuple[int, int, int, int]]) -> float:
    bx1, by1, bx2, by2 = box
    bw, bh = max(1, bx2 - bx1), max(1, by2 - by1)
    mask = np.zeros((bh, bw), dtype=np.uint8)
    for kx1, ky1, kx2, ky2 in kept_boxes:
        ix1, iy1 = max(bx1, kx1) - bx1, max(by1, ky1) - by1
        ix2, iy2 = min(bx2, kx2) - bx1, min(by2, ky2) - by1
        if ix2 > ix1 and iy2 > iy1:
            mask[iy1:iy2, ix1:ix2] = 1
    return float(np.mean(mask))


def refine_brand_by_color(
    crop_bgr: np.ndarray, predicted_class: str, class_names: dict
) -> tuple[int, str, bool]:
    """
    HSV-space chromatic brand verification for Coke (Red), Pepsi (Blue), and Sprite (Green).
    Returns (class_id, refined_class_name, was_refined).
    """
    name_to_id = {v: k for k, v in class_names.items()} if isinstance(class_names, dict) else {}
    orig_id = name_to_id.get(predicted_class, 0)

    if crop_bgr is None or crop_bgr.size == 0:
        return orig_id, predicted_class, False

    hsv = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2HSV)
    h, s, v = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    mask = (s > 40) & (v > 30) & (v < 250)
    if np.sum(mask) < 20:
        return orig_id, predicted_class, False

    val_h = h[mask]
    total_colored = len(val_h)
    red_px = np.sum((val_h <= 14) | (val_h >= 165))
    green_px = np.sum((val_h >= 35) & (val_h <= 85))
    blue_px = np.sum((val_h >= 90) & (val_h <= 140))

    r_ratio = red_px / total_colored
    g_ratio = green_px / total_colored
    b_ratio = blue_px / total_colored

    if b_ratio > 0.28 and b_ratio > r_ratio * 1.25 and b_ratio > g_ratio * 1.25:
        target = "Pepsi"
    elif g_ratio > 0.28 and g_ratio > r_ratio * 1.25 and g_ratio > b_ratio * 1.25:
        target = "Sprite"
    elif r_ratio > 0.28 and r_ratio > b_ratio * 1.25 and r_ratio > g_ratio * 1.25:
        target = "Coke"
    else:
        target = predicted_class

    return name_to_id.get(target, orig_id), target, (target != predicted_class)


def filter_and_deduplicate_boxes(
    raw_boxes: list[dict],
    img_bgr: np.ndarray,
    is_custom: bool,
    hsv_refinement_enabled: bool,
    class_names: dict,
) -> list[DetectionItem]:
    """
    Shared post-processing pipeline: geometric guards, brand-color background filtering,
    enclosing-box suppression, IoU/IoMin/union-coverage deduplication, and optional HSV brand refinement.
    """
    img_h, img_w = img_bgr.shape[:2]
    img_area = max(1, img_h * img_w)

    candidates_raw = []
    for box in raw_boxes:
        x1, y1, x2, y2 = box["bbox"]
        bw, bh = x2 - x1, y2 - y1
        if bw <= 0 or bh <= 0:
            continue
        area = bw * bh
        aspect_ratio = bh / bw
        if aspect_ratio < 1.05 or aspect_ratio > 5.0:
            continue
        if (area / img_area) > 0.15:
            continue

        if is_custom:
            crop_full = img_bgr[max(0, y1):min(img_h, y2), max(0, x1):min(img_w, x2)]
            if not _has_brand_color_presence(crop_full, min_ratio=0.22):
                continue

        candidates_raw.append({**box, "_area": area})

    suppressed = set()
    for i, det_i in enumerate(candidates_raw):
        for j, det_j in enumerate(candidates_raw):
            if i != j and compute_iomin(det_i["bbox"], det_j["bbox"]) > 0.55 and det_i["_area"] > det_j["_area"] * 1.65:
                suppressed.add(i)
                break

    candidates = [d for idx, d in enumerate(candidates_raw) if idx not in suppressed]
    candidates.sort(key=lambda d: d["confidence"], reverse=True)

    deduped = []
    for det in candidates:
        kept_boxes = [k["bbox"] for k in deduped]
        if any(
            compute_iou(det["bbox"], kb) > 0.40 or compute_iomin(det["bbox"], kb) > 0.65
            for kb in kept_boxes
        ):
            continue
        if kept_boxes and _covered_fraction(det["bbox"], kept_boxes) > 0.50:
            continue
        deduped.append(det)

    if len(deduped) >= 4:
        median_area = float(np.median([d["_area"] for d in deduped]))
        deduped = [d for d in deduped if d["_area"] <= median_area * 3.0]

    final_items: list[DetectionItem] = []
    for det in deduped:
        x1, y1, x2, y2 = det["bbox"]
        raw_label = det["class_name"]
        cid = det["class_id"]
        cname = raw_label
        refined_flag = False

        if is_custom and hsv_refinement_enabled:
            pw = int((x2 - x1) * 0.10)
            ph = int((y2 - y1) * 0.10)
            crop = img_bgr[max(0, y1 + ph):min(img_h, y2 - ph), max(0, x1 + pw):min(img_w, x2 - pw)]
            cid, cname, refined_flag = refine_brand_by_color(crop, raw_label, class_names)

        final_items.append(
            DetectionItem(
                class_id=cid,
                class_name=cname,
                yolo_raw_label=raw_label,
                confidence=round(float(det["confidence"]), 4),
                bbox=(x1, y1, x2, y2),
                hsv_refined=refined_flag,
            )
        )

    return final_items


def run_detection_pipeline(
    img_bgr: np.ndarray,
    conf_threshold: float = 0.25,
    iou_threshold: float = 0.45,
    hsv_refinement_enabled: bool = True,
) -> DetectionOutput:
    """Module 2: Run YOLO inference, deduplication, optional HSV refinement, and aggregation."""
    model = get_yolo_model()
    mode = getattr(model, "_rv_mode", "demo")
    name = getattr(model, "_rv_name", "YOLOv8n")
    is_custom = mode == "custom"
    class_names = getattr(model, "names", {0: "Coke", 1: "Pepsi", 2: "Sprite"})
    supported = list(class_names.values()) if is_custom else DEMO_RETAIL_CLASSES

    results = model.predict(
        source=img_bgr,
        conf=conf_threshold,
        iou=iou_threshold,
        agnostic_nms=True,
        verbose=False,
    )

    raw_boxes = []
    if results and len(results) > 0 and results[0].boxes is not None:
        for box in results[0].boxes:
            cid = int(box.cls[0])
            conf = float(box.conf[0])
            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
            label = class_names.get(cid, f"Class {cid}")
            # In COCO fallback mode, keep only retail-relevant classes
            if not is_custom and label not in DEMO_RETAIL_CLASSES:
                continue
            raw_boxes.append(
                {
                    "class_id": cid,
                    "class_name": label,
                    "confidence": conf,
                    "bbox": (x1, y1, x2, y2),
                }
            )

    detections = filter_and_deduplicate_boxes(
        raw_boxes=raw_boxes,
        img_bgr=img_bgr,
        is_custom=is_custom,
        hsv_refinement_enabled=hsv_refinement_enabled,
        class_names=class_names,
    )

    aggregated: dict[str, dict] = {}
    for det in detections:
        if det.class_name not in aggregated:
            aggregated[det.class_name] = {"count": 0, "conf_sum": 0.0, "class_id": det.class_id}
        aggregated[det.class_name]["count"] += 1
        aggregated[det.class_name]["conf_sum"] += det.confidence

    summary = {
        k: {
            "count": v["count"],
            "avg_conf": round(v["conf_sum"] / v["count"], 4) if v["count"] > 0 else 0.0,
            "class_id": v["class_id"],
        }
        for k, v in aggregated.items()
    }
    avg_conf = round(sum(d.confidence for d in detections) / len(detections), 4) if detections else 0.0

    return DetectionOutput(
        model_mode=mode,
        model_name=name,
        supported_classes=supported,
        detections=detections,
        aggregated=summary,
        avg_confidence=avg_conf,
    )


def draw_detections_on_image(img_bgr: np.ndarray, detections: list[DetectionItem]) -> np.ndarray:
    """Draw distinct brand-colored bounding boxes and confidence labels."""
    annotated = img_bgr.copy()
    for det in detections:
        x1, y1, x2, y2 = det.bbox
        color = BRAND_COLORS.get(
            det.class_name, FALLBACK_PALETTE[det.class_id % len(FALLBACK_PALETTE)]
        )
        label = f"{det.class_name} {det.confidence * 100:.0f}%"
        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)

        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.52, 1)
        label_y = max(y1 - 8, th + 6)
        cv2.rectangle(annotated, (x1, label_y - th - 6), (x1 + tw + 8, label_y + 2), color, -1)
        cv2.putText(
            annotated,
            label,
            (x1 + 4, label_y - 2),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.52,
            (255, 255, 255),
            1,
            cv2.LINE_AA,
        )
    return annotated
