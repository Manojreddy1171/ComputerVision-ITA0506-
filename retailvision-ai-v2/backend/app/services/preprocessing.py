import uuid
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from app.core.config import settings

ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}
MAX_WIDTH = 1280
MAX_HEIGHT = 1280
MIN_WIDTH = 120
MIN_HEIGHT = 120


@dataclass
class PreprocessedImageResult:
    original_bgr: np.ndarray
    processed_bgr: np.ndarray
    width: int
    height: int
    file_size_kb: float
    brightness_score: float
    sharpness_score: float
    quality_status: str  # good | warning | poor
    quality_warnings: list[str]
    safe_filename: str


def validate_image_extension(filename: str) -> str:
    """Validate file extension and return lowercase extension without dot."""
    if not filename or "." not in filename:
        raise ValueError("Invalid filename: missing image extension.")
    ext = filename.rsplit(".", 1)[-1].strip().lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(
            f"Unsupported image format '.{ext}'. Supported formats: JPG, JPEG, PNG, WEBP."
        )
    return ext


def validate_file_size(file_bytes: bytes) -> float:
    """Validate uploaded byte payload size and return size in KB."""
    if not file_bytes:
        raise ValueError("Uploaded image file is empty (0 bytes).")
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if len(file_bytes) > max_bytes:
        raise ValueError(
            f"Image exceeds maximum allowed size of {settings.MAX_UPLOAD_MB} MB."
        )
    return round(len(file_bytes) / 1024.0, 2)


def decode_image_bytes(file_bytes: bytes) -> np.ndarray:
    """Decode raw bytes into an OpenCV BGR array."""
    nparr = np.frombuffer(file_bytes, np.uint8)
    img_bgr = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img_bgr is None or img_bgr.size == 0:
        raise ValueError("Unable to decode image. File may be corrupt or unsupported.")
    h, w = img_bgr.shape[:2]
    if w < MIN_WIDTH or h < MIN_HEIGHT:
        raise ValueError(
            f"Image dimensions ({w}x{h}) are too small. Minimum required is {MIN_WIDTH}x{MIN_HEIGHT}px."
        )
    return img_bgr


def resize_proportionally(
    img_bgr: np.ndarray, max_w: int = MAX_WIDTH, max_h: int = MAX_HEIGHT
) -> np.ndarray:
    """Proportionally resize image so neither dimension exceeds max_w / max_h."""
    h, w = img_bgr.shape[:2]
    scale = min(max_w / w, max_h / h, 1.0)
    if scale < 1.0:
        new_w = max(1, int(w * scale))
        new_h = max(1, int(h * scale))
        return cv2.resize(img_bgr, (new_w, new_h), interpolation=cv2.INTER_AREA)
    return img_bgr


def analyze_image_quality(img_bgr: np.ndarray) -> tuple[float, float, str, list[str]]:
    """
    Analyze brightness (mean grayscale intensity) and sharpness (Laplacian variance).
    Returns (brightness_score, sharpness_score, quality_status, warnings).
    """
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    brightness = float(np.mean(gray))
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    h, w = img_bgr.shape[:2]

    warnings: list[str] = []
    severe_issues = 0

    if brightness < 45.0:
        warnings.append(
            f"Low brightness detected (score {brightness:.1f}/255). Poor lighting may reduce detection recall."
        )
        if brightness < 28.0:
            severe_issues += 1
    elif brightness > 238.0:
        warnings.append(
            f"Overexposed shelf image (brightness {brightness:.1f}/255). Glare may hide product labels."
        )
        if brightness > 248.0:
            severe_issues += 1

    if sharpness < 35.0:
        warnings.append(
            f"Motion blur or low sharpness detected (Laplacian variance {sharpness:.1f}). Verification recommended."
        )
        if sharpness < 15.0:
            severe_issues += 1

    if min(w, h) < 300:
        warnings.append(
            f"Low image resolution ({w}x{h}px). Higher resolution (>=640px) improves small-item accuracy."
        )

    if severe_issues >= 1 or len(warnings) >= 2:
        status = "poor"
    elif len(warnings) == 1:
        status = "warning"
    else:
        status = "good"

    return round(brightness, 2), round(sharpness, 2), status, warnings


def enhance_image(img_bgr: np.ndarray) -> np.ndarray:
    """Apply 3x3 Gaussian blur noise reduction and LAB-space CLAHE contrast enhancement."""
    blurred = cv2.GaussianBlur(img_bgr, (3, 3), 0)
    lab = cv2.cvtColor(blurred, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    l_eq = clahe.apply(l_ch)
    lab_eq = cv2.merge([l_eq, a_ch, b_ch])
    return cv2.cvtColor(lab_eq, cv2.COLOR_LAB2BGR)


def run_preprocessing_pipeline(
    file_bytes: bytes,
    original_filename: str,
    preprocessing_enabled: bool = True,
) -> PreprocessedImageResult:
    """
    Module 1 complete pipeline: validate format & size -> decode -> proportional resize ->
    quality inspection -> optional Gaussian Blur + CLAHE enhancement.
    """
    ext = validate_image_extension(original_filename)
    size_kb = validate_file_size(file_bytes)
    decoded = decode_image_bytes(file_bytes)
    resized = resize_proportionally(decoded)

    brightness, sharpness, quality_status, quality_warnings = analyze_image_quality(resized)
    processed = enhance_image(resized) if preprocessing_enabled else resized.copy()

    h, w = resized.shape[:2]
    safe_name = f"{uuid.uuid4().hex}.{ 'jpg' if ext == 'jpeg' else ext }"

    return PreprocessedImageResult(
        original_bgr=resized,
        processed_bgr=processed,
        width=w,
        height=h,
        file_size_kb=size_kb,
        brightness_score=brightness,
        sharpness_score=sharpness,
        quality_status=quality_status,
        quality_warnings=quality_warnings,
        safe_filename=safe_name,
    )


def save_image_pair(
    original_bgr: np.ndarray,
    annotated_bgr: np.ndarray,
    safe_filename: str,
    processed_bgr: np.ndarray | None = None,
) -> tuple[str, str]:
    """Save original, optional preprocessed (Blur + CLAHE), and annotated images into storage."""
    settings.uploads_path.mkdir(parents=True, exist_ok=True)
    settings.annotated_path.mkdir(parents=True, exist_ok=True)

    stem = Path(safe_filename).stem
    orig_file = f"{stem}_orig.jpg"
    prep_file = f"{stem}_prep.jpg"
    ann_file = f"{stem}_annotated.jpg"

    cv2.imwrite(str(settings.uploads_path / orig_file), original_bgr, [cv2.IMWRITE_JPEG_QUALITY, 92])
    if processed_bgr is not None:
        cv2.imwrite(str(settings.uploads_path / prep_file), processed_bgr, [cv2.IMWRITE_JPEG_QUALITY, 92])
    cv2.imwrite(str(settings.annotated_path / ann_file), annotated_bgr, [cv2.IMWRITE_JPEG_QUALITY, 92])

    return f"uploads/{orig_file}", f"annotated/{ann_file}"
