"""FastAPI application for the AgriPulse Core Platform API."""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.schemas.telemetry import IngestResponse, TelemetryBatch, TelemetryReading


@asynccontextmanager
async def lifespan(app: FastAPI):
    # In-memory latest device shadow map until TimescaleDB/Redis repositories are wired.
    app.state.latest_telemetry = {}
    yield
    app.state.latest_telemetry.clear()


app = FastAPI(title="AgriPulse Core API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "backend"}


@app.post("/api/v1/ingest/telemetry", response_model=IngestResponse)
async def ingest_telemetry(
    batch: TelemetryBatch,
    x_device_api_key: str | None = Header(default=None),
) -> IngestResponse:
    if x_device_api_key != settings.ingest_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Device-API-Key",
        )

    latest: dict[str, TelemetryReading] = app.state.latest_telemetry
    for reading in batch.readings:
        latest[reading.device_id] = reading

    return IngestResponse(
        accepted=len(batch.readings),
        received_at=datetime.now(UTC),
    )


@app.get("/api/v1/telemetry/latest", response_model=dict[str, TelemetryReading])
async def get_latest_telemetry() -> dict[str, TelemetryReading]:
    return app.state.latest_telemetry
