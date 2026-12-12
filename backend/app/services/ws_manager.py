"""WebSocket connection manager for live telemetry streaming."""

from __future__ import annotations

from typing import Any

from fastapi import WebSocket


class TelemetryWebSocketManager:
    """Tracks connected WebSocket clients and broadcasts JSON envelopes."""

    def __init__(self) -> None:
        self.active_connections: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.discard(websocket)

    async def broadcast_json(self, payload: dict[str, Any]) -> None:
        if not self.active_connections:
            return

        stale: list[WebSocket] = []
        for connection in list(self.active_connections):
            try:
                await connection.send_json(payload)
            except Exception:  # noqa: BLE001
                stale.append(connection)

        for connection in stale:
            self.disconnect(connection)
