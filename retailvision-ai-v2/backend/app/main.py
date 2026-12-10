from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.api import routes_admin, routes_analytics, routes_auth, routes_inspections, routes_products, routes_shelves
from app.core.config import settings
from app.core.logging_config import logger
from app.database.init_db import init_database
from app.services.detection import get_model_metadata


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info("Starting %s v%s...", settings.APP_NAME, settings.APP_VERSION)
    init_database()
    yield
    logger.info("Shutting down %s.", settings.APP_NAME)


app = FastAPI(
    title=f"{settings.APP_NAME} API",
    description="Intelligent Retail Shelf Monitoring, Product Availability Detection and Revenue Loss Estimation System",
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(routes_auth.router)
app.include_router(routes_shelves.router)
app.include_router(routes_inspections.router)
app.include_router(routes_products.router)
app.include_router(routes_analytics.router)
app.include_router(routes_admin.router)


@app.get("/api/health", tags=["Health"])
def health_check():
    model_meta = get_model_metadata()
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "model_mode": model_meta["model_mode"],
        "supported_classes": model_meta["supported_classes"],
    }


@app.get("/api/media/{folder}/{filepath:path}", tags=["Media"])
def serve_media_file(folder: str, filepath: str):
    """Safely serve stored uploads, annotated results, or nested sample shelf images."""
    if folder == "uploads":
        base_dir = settings.uploads_path.resolve()
        target = (base_dir / Path(filepath).name).resolve()
    elif folder == "annotated":
        base_dir = settings.annotated_path.resolve()
        target = (base_dir / Path(filepath).name).resolve()
    elif folder == "samples":
        base_dir = settings.samples_path.resolve()
        target = (base_dir / filepath.lstrip("/")).resolve()
    else:
        raise HTTPException(status_code=404, detail="Media folder not found.")

    if not target.is_relative_to(base_dir) or not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Media file not found.")
    return FileResponse(path=target)
