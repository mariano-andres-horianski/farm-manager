"""FastAPI application for the AgriPulse physics-coupled device simulator."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from sim.config import settings
from sim.models import (
    ClockState,
    ClockUpdateRequest,
    CommandRequest,
    CommandResponse,
    DeviceState,
    FaultRequest,
    FaultResponse,
    ZoneInfo,
)
from sim.physics import FarmWorld

logger = logging.getLogger("agripulse.simulator")


async def _simulation_loop(app: FastAPI) -> None:
    async with httpx.AsyncClient(timeout=5.0) as client:
        while True:
            await asyncio.sleep(settings.tick_interval_seconds)
            world: FarmWorld = app.state.world
            world.step(settings.tick_interval_seconds)

            if not settings.push_enabled:
                continue

            batch = world.build_telemetry_batch()
            if not batch.readings:
                continue

            try:
                resp = await client.post(
                    settings.backend_ingest_url,
                    json=batch.model_dump(mode="json"),
                    headers={"X-Device-API-Key": settings.ingest_api_key},
                )
                resp.raise_for_status()
            except Exception as exc:  # noqa: BLE001
                logger.warning("Telemetry push to backend failed: %s", exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.world = FarmWorld(time_scale=settings.default_time_scale)
    task = asyncio.create_task(_simulation_loop(app))
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="AgriPulse Device Simulator", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "simulator"}


@app.get("/api/v1/zones", response_model=list[ZoneInfo])
async def list_zones() -> list[ZoneInfo]:
    world: FarmWorld = app.state.world
    return list(world.zones.values())


@app.get("/api/v1/devices", response_model=list[DeviceState])
async def list_devices() -> list[DeviceState]:
    world: FarmWorld = app.state.world
    return list(world.devices.values())


@app.get("/api/v1/devices/{device_id}/state", response_model=DeviceState)
async def get_device_state(device_id: str) -> DeviceState:
    world: FarmWorld = app.state.world
    dev = world.devices.get(device_id)
    if dev is None:
        raise HTTPException(status_code=404, detail=f"Device '{device_id}' not found")
    return dev


@app.post("/api/v1/devices/{device_id}/commands", response_model=CommandResponse)
async def send_command(device_id: str, cmd: CommandRequest) -> CommandResponse:
    world: FarmWorld = app.state.world
    res = world.apply_command(device_id, cmd)
    if res is None:
        raise HTTPException(status_code=404, detail=f"Device '{device_id}' not found")
    return res


@app.get("/api/v1/sim/clock", response_model=ClockState)
async def get_clock() -> ClockState:
    world: FarmWorld = app.state.world
    return world.clock_state()


@app.patch("/api/v1/sim/clock", response_model=ClockState)
async def update_clock(req: ClockUpdateRequest) -> ClockState:
    world: FarmWorld = app.state.world
    if req.paused is not None:
        world.paused = req.paused
    if req.time_scale is not None:
        world.time_scale = req.time_scale
    return world.clock_state()


@app.post("/api/v1/sim/faults", response_model=FaultResponse)
async def inject_fault(req: FaultRequest) -> FaultResponse:
    world: FarmWorld = app.state.world
    if req.fault_type != "heatwave" and req.target_id not in world.devices:
        raise HTTPException(status_code=404, detail=f"Device '{req.target_id}' not found")
    return world.apply_fault(req)
