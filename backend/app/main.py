"""FastAPI application for the AgriPulse Core Platform API."""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated

from fastapi import (
    FastAPI,
    Header,
    HTTPException,
    Query,
    Response,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db.session import create_engine_and_sessionmaker
from app.schemas.analytics import AnalyticsOverviewResponse, AnalyticsRange
from app.schemas.rules import (
    Alert,
    AlertActionRequest,
    AlertSeverity,
    AlertStatus,
    AutomationRule,
    AutomationRuleCreate,
    AutomationRuleUpdate,
    RuleEvaluationResult,
)
from app.schemas.telemetry import (
    IngestResponse,
    TelemetryBatch,
    TelemetryHistoryResponse,
    TelemetryReading,
    TelemetrySummaryResponse,
    TimeWindow,
)
from app.services.analytics_service import AnalyticsService
from app.services.rules_engine import RulesEngine
from app.services.telemetry_store import TelemetryStore
from app.services.ws_manager import TelemetryWebSocketManager


@asynccontextmanager
async def lifespan(app: FastAPI):
    engine = None
    session_factory = None
    if settings.db_enabled:
        engine, session_factory = create_engine_and_sessionmaker(settings.database_url)

    store = TelemetryStore(session_factory=session_factory)
    ws_manager = TelemetryWebSocketManager()
    rules_engine = RulesEngine(
        session_factory=session_factory,
        ws_manager=ws_manager,
        simulator_base_url=settings.simulator_base_url,
    )

    if settings.db_enabled:
        await store.hydrate_from_db()
    await rules_engine.initialize()

    app.state.telemetry_store = store
    app.state.ws_manager = ws_manager
    app.state.rules_engine = rules_engine
    app.state.analytics_service = AnalyticsService(store=store, rules_engine=rules_engine)

    try:
        yield
    finally:
        if engine is not None:
            await engine.dispose()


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

    store: TelemetryStore = app.state.telemetry_store
    ws_manager: TelemetryWebSocketManager = app.state.ws_manager
    rules_engine: RulesEngine = app.state.rules_engine

    accepted = await store.record_batch(batch.readings)
    received_at = datetime.now(UTC)

    if batch.readings:
        await ws_manager.broadcast_json(
            {
                "type": "telemetry.update",
                "timestamp": received_at.isoformat(),
                "payload": {
                    "readings": [r.model_dump(mode="json") for r in batch.readings],
                },
            }
        )
        await rules_engine.evaluate_batch(batch.readings, store.latest)

    return IngestResponse(
        accepted=accepted,
        received_at=received_at,
    )


@app.get("/api/v1/telemetry/latest", response_model=dict[str, TelemetryReading])
async def get_latest_telemetry() -> dict[str, TelemetryReading]:
    store: TelemetryStore = app.state.telemetry_store
    return store.latest


@app.get("/api/v1/telemetry/history", response_model=TelemetryHistoryResponse)
async def get_telemetry_history(
    device_id: str,
    window: TimeWindow = "15m",
    limit: int = Query(default=240, ge=1, le=2000),
) -> TelemetryHistoryResponse:
    store: TelemetryStore = app.state.telemetry_store
    return await store.get_history(device_id=device_id, window=window, limit=limit)


@app.get("/api/v1/telemetry/summary", response_model=TelemetrySummaryResponse)
async def get_telemetry_summary() -> TelemetrySummaryResponse:
    store: TelemetryStore = app.state.telemetry_store
    return await store.get_summary()


@app.get("/api/v1/rules", response_model=list[AutomationRule])
async def list_rules() -> list[AutomationRule]:
    rules_engine: RulesEngine = app.state.rules_engine
    return rules_engine.list_rules()


@app.post("/api/v1/rules", response_model=AutomationRule, status_code=status.HTTP_201_CREATED)
async def create_rule(data: AutomationRuleCreate) -> AutomationRule:
    rules_engine: RulesEngine = app.state.rules_engine
    return await rules_engine.create_rule(data)


@app.patch("/api/v1/rules/{rule_id}", response_model=AutomationRule)
async def update_rule(rule_id: str, patch: AutomationRuleUpdate) -> AutomationRule:
    rules_engine: RulesEngine = app.state.rules_engine
    updated = await rules_engine.update_rule(rule_id, patch)
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Rule '{rule_id}' not found")
    return updated


@app.delete("/api/v1/rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_rule(rule_id: str) -> Response:
    rules_engine: RulesEngine = app.state.rules_engine
    deleted = await rules_engine.delete_rule(rule_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Rule '{rule_id}' not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post("/api/v1/rules/{rule_id}/evaluate", response_model=RuleEvaluationResult)
async def evaluate_rule_now(rule_id: str) -> RuleEvaluationResult:
    rules_engine: RulesEngine = app.state.rules_engine
    store: TelemetryStore = app.state.telemetry_store
    rule = rules_engine.rules.get(rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail=f"Rule '{rule_id}' not found")
    return await rules_engine.evaluate_rule(rule, store.latest, force=True)


@app.get("/api/v1/alerts", response_model=list[Alert])
async def list_alerts(
    alert_status: Annotated[AlertStatus | None, Query(alias="status")] = None,
    severity: AlertSeverity | None = None,
    limit: int = Query(default=100, ge=1, le=500),
) -> list[Alert]:
    rules_engine: RulesEngine = app.state.rules_engine
    return rules_engine.list_alerts(status=alert_status, severity=severity, limit=limit)


@app.post("/api/v1/alerts/{alert_id}/acknowledge", response_model=Alert)
async def acknowledge_alert(
    alert_id: str,
    body: AlertActionRequest | None = None,
) -> Alert:
    rules_engine: RulesEngine = app.state.rules_engine
    updated = await rules_engine.acknowledge_alert(
        alert_id,
        note=body.note if body else None,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Alert '{alert_id}' not found")
    return updated


@app.post("/api/v1/alerts/{alert_id}/resolve", response_model=Alert)
async def resolve_alert(
    alert_id: str,
    body: AlertActionRequest | None = None,
) -> Alert:
    rules_engine: RulesEngine = app.state.rules_engine
    updated = await rules_engine.resolve_alert(
        alert_id,
        note=body.note if body else None,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Alert '{alert_id}' not found")
    return updated


@app.get("/api/v1/analytics/overview", response_model=AnalyticsOverviewResponse)
async def get_analytics_overview(
    range_key: Annotated[AnalyticsRange, Query(alias="range")] = "24h",
) -> AnalyticsOverviewResponse:
    analytics: AnalyticsService = app.state.analytics_service
    return await analytics.get_overview(range_key=range_key)


@app.get("/api/v1/reports/export.csv")
async def export_report_csv(
    range_key: Annotated[AnalyticsRange, Query(alias="range")] = "24h",
) -> Response:
    analytics: AnalyticsService = app.state.analytics_service
    overview = await analytics.get_overview(range_key=range_key)
    csv_text = analytics.build_csv_report(overview)
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="agripulse-report-{range_key}.csv"'
        },
    )


@app.get("/api/v1/reports/export.pdf")
async def export_report_pdf(
    range_key: Annotated[AnalyticsRange, Query(alias="range")] = "24h",
) -> Response:
    analytics: AnalyticsService = app.state.analytics_service
    overview = await analytics.get_overview(range_key=range_key)
    pdf_bytes = analytics.build_pdf_report(overview)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="agripulse-report-{range_key}.pdf"'
        },
    )


@app.websocket("/ws/telemetry")
async def telemetry_websocket(websocket: WebSocket) -> None:
    ws_manager: TelemetryWebSocketManager = app.state.ws_manager
    store: TelemetryStore = app.state.telemetry_store
    await ws_manager.connect(websocket)

    try:
        if store.latest:
            await websocket.send_json(
                {
                    "type": "telemetry.update",
                    "timestamp": datetime.now(UTC).isoformat(),
                    "payload": {
                        "readings": [
                            r.model_dump(mode="json") for r in store.latest.values()
                        ],
                    },
                }
            )

        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
