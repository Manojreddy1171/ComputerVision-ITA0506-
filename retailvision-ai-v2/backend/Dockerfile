FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender1 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY backend /app/backend
COPY models /app/models
COPY data /app/data
COPY samples /app/samples
RUN mkdir -p /app/storage/uploads /app/storage/annotated /app/storage/reports

WORKDIR /app/backend

ENV MODEL_PATH=/app/models/best.pt \
    FALLBACK_MODEL_PATH=/app/models/yolov8n.pt \
    SAMPLES_DIR=/app/samples \
    STORAGE_DIR=/app/storage \
    DATA_YAML_PATH=/app/data/dataset.yaml \
    DATABASE_URL=sqlite:////app/storage/retailvision.db

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
