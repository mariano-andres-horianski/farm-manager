"""IF-THEN automation rules engine with safety interlocks, cooldowns, and alert lifecycle."""

from __future__ import annotations

import logging
import re
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import httpx
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import AlertRow, AutomationRuleRow
from app.schemas.rules import (
    Alert,
    AlertSeverity,
    AlertStatus,
    AutomationRule,
    AutomationRuleCreate,
    AutomationRuleUpdate,
    RuleEvaluationResult,
    RuleInterlock,
    RuleOperator,
)
from app.schemas.telemetry import TelemetryReading
from app.services.ws_manager import TelemetryWebSocketManager

logger = logging.getLogger("agripulse.rules")

CommandDispatcher = Callable[[str, str, bool | float | str | None], Awaitable[tuple[str, str]]]

CISTERN_DRY_RUN_MIN_PCT = 15.0

DEFAULT_SEED_RULES: list[AutomationRuleCreate] = [
    AutomationRuleCreate(
        id="auto-irrigate-north",
        name="Auto-Irrigate North Field",
        description="Open North Field drip valve when soil moisture drops below 28%.",
        enabled=True,
        source_device_id="soil-north-01",
        metric="moisture_pct",
        operator="<",
        threshold=28.0,
        target_device_id="irrig-north-01",
        action="open_valve",
        cooldown_seconds=300,
        severity="info",
        interlocks=[
            RuleInterlock(
                device_id="cistern-01",
                metric="level_pct",
                operator=">=",
                threshold=CISTERN_DRY_RUN_MIN_PCT,
            )
        ],
    ),
    AutomationRuleCreate(
        id="stop-irrigate-north",
        name="Stop Irrigation at Target Moisture",
        description="Close North Field drip valve once soil moisture reaches 45%.",
        enabled=True,
        source_device_id="soil-north-01",
        metric="moisture_pct",
        operator=">=",
        threshold=45.0,
        target_device_id="irrig-north-01",
        action="close_valve",
        cooldown_seconds=120,
        severity="info",
    ),
    AutomationRuleCreate(
        id="detect-pipe-leak",
        name="Pipe Leak Auto-Shutoff",
        description="Close manifold valve and raise critical alert on abnormal flow (>= 80 L/min).",
        enabled=True,
        source_device_id="irrig-north-01",
        metric="flow_l_min",
        operator=">=",
        threshold=80.0,
        target_device_id="irrig-north-01",
        action="close_valve",
        cooldown_seconds=60,
        severity="critical",
    ),
    AutomationRuleCreate(
        id="gh-heat-protect",
        name="Greenhouse Overheat Ventilation",
        description="Open greenhouse roof vents when indoor temperature exceeds 30°C.",
        enabled=True,
        source_device_id="gh-alpha-01",
        metric="temp_c",
        operator=">",
        threshold=30.0,
        target_device_id="gh-alpha-01",
        action="set_vent",
        action_value=True,
        cooldown_seconds=120,
        severity="warning",
    ),
    AutomationRuleCreate(
        id="cistern-low-reserve",
        name="Cistern Low Reserve Alarm",
        description="Alert operators when main cistern reserve falls below 20%.",
        enabled=True,
        source_device_id="cistern-01",
        metric="level_pct",
        operator="<",
        threshold=20.0,
        cooldown_seconds=180,
        severity="critical",
    ),
]


def compare(value: float, operator: RuleOperator, threshold: float) -> bool:
    """Evaluate a numeric threshold condition."""
    if operator == "<":
        return value < threshold
    if operator == "<=":
        return value <= threshold
    if operator == ">":
        return value > threshold
    if operator == ">=":
        return value >= threshold
    return value == threshold


def _slugify(text_value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text_value.lower()).strip("-")
    return slug[:48] or f"rule-{uuid4().hex[:8]}"


def _rule_from_row(row: AutomationRuleRow) -> AutomationRule:
    raw_val = row.action_value.get("value") if isinstance(row.action_value, dict) else None
    interlocks = [RuleInterlock(**item) for item in (row.interlocks or [])]
    return AutomationRule(
        id=row.id,
        name=row.name,
        description=row.description,
        enabled=row.enabled,
        source_device_id=row.source_device_id,
        metric=row.metric,
        operator=row.operator,  # type: ignore[arg-type]
        threshold=row.threshold,
        target_device_id=row.target_device_id,
        action=row.action,
        action_value=raw_val,
        cooldown_seconds=row.cooldown_seconds,
        severity=row.severity,  # type: ignore[arg-type]
        interlocks=interlocks,
        last_triggered_at=row.last_triggered_at,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _alert_from_row(row: AlertRow) -> Alert:
    return Alert(
        id=row.id,
        rule_id=row.rule_id,
        device_id=row.device_id,
        severity=row.severity,  # type: ignore[arg-type]
        status=row.status,  # type: ignore[arg-type]
        title=row.title,
        message=row.message,
        metric_value=row.metric_value,
        threshold=row.threshold,
        interlock_blocked=row.interlock_blocked,
        ack_note=row.ack_note,
        acknowledged_at=row.acknowledged_at,
        resolved_at=row.resolved_at,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


class RulesEngine:
    """Evaluates telemetry against automation rules and manages alert lifecycles."""

    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession] | None,
        ws_manager: TelemetryWebSocketManager,
        simulator_base_url: str,
        command_dispatcher: CommandDispatcher | None = None,
    ) -> None:
        self.session_factory = session_factory
        self.ws_manager = ws_manager
        self.simulator_base_url = simulator_base_url.rstrip("/")
        self.command_dispatcher = command_dispatcher or self._http_dispatch_command
        self.rules: dict[str, AutomationRule] = {}
        self.alerts: dict[str, Alert] = {}

    async def _http_dispatch_command(
        self,
        device_id: str,
        action: str,
        value: bool | float | str | None,
    ) -> tuple[str, str]:
        payload: dict[str, Any] = {"action": action}
        if value is not None:
            payload["value"] = value

        url = f"{self.simulator_base_url}/api/v1/devices/{device_id}/commands"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.post(url, json=payload)
                resp.raise_for_status()
                body = resp.json()
                return str(body.get("status", "ACKED")), str(
                    body.get("message", f"Dispatched {action}")
                )
        except Exception as exc:  # noqa: BLE001
            logger.warning("Failed dispatching %s to %s: %s", action, device_id, exc)
            return "FAILED", str(exc)

    async def initialize(self) -> None:
        """Load persisted rules/alerts from DB and idempotently seed defaults."""
        if self.session_factory is not None:
            async with self.session_factory() as session:
                rule_rows = (await session.scalars(select(AutomationRuleRow))).all()
                for row in rule_rows:
                    rule = _rule_from_row(row)
                    self.rules[rule.id] = rule

                alert_rows = (
                    await session.scalars(
                        select(AlertRow).order_by(AlertRow.created_at.desc())
                    )
                ).all()
                for row in alert_rows:
                    alert = _alert_from_row(row)
                    self.alerts[alert.id] = alert

        for seed in DEFAULT_SEED_RULES:
            if seed.id and seed.id not in self.rules:
                await self.create_rule(seed)

    def list_rules(self) -> list[AutomationRule]:
        return sorted(self.rules.values(), key=lambda r: r.created_at)

    async def create_rule(self, data: AutomationRuleCreate) -> AutomationRule:
        now = datetime.now(UTC)
        base_id = data.id or _slugify(data.name)
        rule_id = base_id if base_id not in self.rules else f"{base_id}-{uuid4().hex[:6]}"

        rule = AutomationRule(
            id=rule_id,
            name=data.name,
            description=data.description,
            enabled=data.enabled,
            source_device_id=data.source_device_id,
            metric=data.metric,
            operator=data.operator,
            threshold=data.threshold,
            target_device_id=data.target_device_id,
            action=data.action,
            action_value=data.action_value,
            cooldown_seconds=data.cooldown_seconds,
            severity=data.severity,
            interlocks=list(data.interlocks),
            last_triggered_at=None,
            created_at=now,
            updated_at=now,
        )
        self.rules[rule.id] = rule

        if self.session_factory is not None:
            row = AutomationRuleRow(
                id=rule.id,
                name=rule.name,
                description=rule.description,
                enabled=rule.enabled,
                source_device_id=rule.source_device_id,
                metric=rule.metric,
                operator=rule.operator,
                threshold=rule.threshold,
                target_device_id=rule.target_device_id,
                action=rule.action,
                action_value=(
                    {"value": rule.action_value} if rule.action_value is not None else None
                ),
                cooldown_seconds=rule.cooldown_seconds,
                severity=rule.severity,
                interlocks=[item.model_dump() for item in rule.interlocks],
                last_triggered_at=None,
                created_at=rule.created_at,
                updated_at=rule.updated_at,
            )
            async with self.session_factory() as session:
                session.add(row)
                await session.commit()

        return rule

    async def update_rule(
        self, rule_id: str, patch: AutomationRuleUpdate
    ) -> AutomationRule | None:
        existing = self.rules.get(rule_id)
        if existing is None:
            return None

        updates = patch.model_dump(exclude_unset=True)
        updates["updated_at"] = datetime.now(UTC)
        updated = existing.model_copy(update=updates)
        self.rules[rule_id] = updated

        if self.session_factory is not None:
            db_values: dict[str, Any] = {
                "name": updated.name,
                "description": updated.description,
                "enabled": updated.enabled,
                "operator": updated.operator,
                "threshold": updated.threshold,
                "target_device_id": updated.target_device_id,
                "action": updated.action,
                "action_value": (
                    {"value": updated.action_value}
                    if updated.action_value is not None
                    else None
                ),
                "cooldown_seconds": updated.cooldown_seconds,
                "severity": updated.severity,
                "interlocks": [item.model_dump() for item in updated.interlocks],
                "updated_at": updated.updated_at,
            }
            async with self.session_factory() as session:
                await session.execute(
                    update(AutomationRuleRow)
                    .where(AutomationRuleRow.id == rule_id)
                    .values(**db_values)
                )
                await session.commit()

        return updated

    async def delete_rule(self, rule_id: str) -> bool:
        if rule_id not in self.rules:
            return False
        del self.rules[rule_id]

        if self.session_factory is not None:
            async with self.session_factory() as session:
                await session.execute(
                    delete(AutomationRuleRow).where(AutomationRuleRow.id == rule_id)
                )
                await session.commit()
        return True

    def list_alerts(
        self,
        status: AlertStatus | None = None,
        severity: AlertSeverity | None = None,
        limit: int = 100,
    ) -> list[Alert]:
        items = list(self.alerts.values())
        if status is not None:
            items = [a for a in items if a.status == status]
        if severity is not None:
            items = [a for a in items if a.severity == severity]
        items.sort(key=lambda a: a.created_at, reverse=True)
        return items[:limit]

    async def acknowledge_alert(self, alert_id: str, note: str | None = None) -> Alert | None:
        existing = self.alerts.get(alert_id)
        if existing is None:
            return None
        now = datetime.now(UTC)
        updated = existing.model_copy(
            update={
                "status": "ACKNOWLEDGED",
                "ack_note": note if note is not None else existing.ack_note,
                "acknowledged_at": existing.acknowledged_at or now,
                "updated_at": now,
            }
        )
        await self._save_alert_update(updated)
        await self._broadcast("alert.updated", updated.model_dump(mode="json"), now)
        return updated

    async def resolve_alert(self, alert_id: str, note: str | None = None) -> Alert | None:
        existing = self.alerts.get(alert_id)
        if existing is None:
            return None
        now = datetime.now(UTC)
        updated = existing.model_copy(
            update={
                "status": "RESOLVED",
                "ack_note": note if note is not None else existing.ack_note,
                "resolved_at": now,
                "updated_at": now,
            }
        )
        await self._save_alert_update(updated)
        await self._broadcast("alert.updated", updated.model_dump(mode="json"), now)
        return updated

    async def _save_alert_update(self, alert: Alert) -> None:
        self.alerts[alert.id] = alert
        if self.session_factory is not None:
            async with self.session_factory() as session:
                await session.execute(
                    update(AlertRow)
                    .where(AlertRow.id == alert.id)
                    .values(
                        status=alert.status,
                        ack_note=alert.ack_note,
                        acknowledged_at=alert.acknowledged_at,
                        resolved_at=alert.resolved_at,
                        updated_at=alert.updated_at,
                    )
                )
                await session.commit()

    def _find_active_alert(self, device_id: str, rule_id: str) -> Alert | None:
        for alert in self.alerts.values():
            if (
                alert.device_id == device_id
                and alert.rule_id == rule_id
                and alert.status in ("OPEN", "ACKNOWLEDGED")
            ):
                return alert
        return None

    async def _create_or_dedup_alert(
        self,
        *,
        rule: AutomationRule,
        severity: AlertSeverity,
        title: str,
        message: str,
        metric_value: float,
        interlock_blocked: bool,
        now: datetime,
    ) -> tuple[Alert, bool]:
        existing = self._find_active_alert(rule.source_device_id, rule.id)
        if existing is not None:
            return existing, False

        alert = Alert(
            id=f"alert-{uuid4().hex[:10]}",
            rule_id=rule.id,
            device_id=rule.source_device_id,
            severity=severity,
            status="OPEN",
            title=title,
            message=message,
            metric_value=metric_value,
            threshold=rule.threshold,
            interlock_blocked=interlock_blocked,
            ack_note=None,
            acknowledged_at=None,
            resolved_at=None,
            created_at=now,
            updated_at=now,
        )
        self.alerts[alert.id] = alert

        if self.session_factory is not None:
            row = AlertRow(
                id=alert.id,
                rule_id=alert.rule_id,
                device_id=alert.device_id,
                severity=alert.severity,
                status=alert.status,
                title=alert.title,
                message=alert.message,
                metric_value=alert.metric_value,
                threshold=alert.threshold,
                interlock_blocked=alert.interlock_blocked,
                ack_note=None,
                acknowledged_at=None,
                resolved_at=None,
                created_at=alert.created_at,
                updated_at=alert.updated_at,
            )
            async with self.session_factory() as session:
                session.add(row)
                await session.commit()

        return alert, True

    async def _mark_triggered(self, rule: AutomationRule, now: datetime) -> None:
        updated = rule.model_copy(update={"last_triggered_at": now, "updated_at": now})
        self.rules[rule.id] = updated
        if self.session_factory is not None:
            async with self.session_factory() as session:
                await session.execute(
                    update(AutomationRuleRow)
                    .where(AutomationRuleRow.id == rule.id)
                    .values(last_triggered_at=now, updated_at=now)
                )
                await session.commit()

    def _check_interlocks(
        self,
        rule: AutomationRule,
        latest_by_device: dict[str, TelemetryReading],
    ) -> str | None:
        interlocks = list(rule.interlocks)

        # Mandatory hardware safety guard: never start irrigation if cistern < 15%
        if (
            rule.action == "open_valve"
            and rule.target_device_id
            and rule.target_device_id.startswith("irrig-")
            and not any(
                il.device_id == "cistern-01" and il.metric == "level_pct" for il in interlocks
            )
        ):
            interlocks.append(
                RuleInterlock(
                    device_id="cistern-01",
                    metric="level_pct",
                    operator=">=",
                    threshold=CISTERN_DRY_RUN_MIN_PCT,
                )
            )

        for interlock in interlocks:
            reading = latest_by_device.get(interlock.device_id)
            if reading is None or interlock.metric not in reading.metrics:
                return (
                    f"Safety interlock blocked: missing {interlock.device_id}.{interlock.metric}"
                )
            current = reading.metrics[interlock.metric]
            if not compare(current, interlock.operator, interlock.threshold):
                return (
                    f"Safety interlock blocked: {interlock.device_id}.{interlock.metric} "
                    f"({current}) failed {interlock.operator} {interlock.threshold}"
                )
        return None

    async def _broadcast(
        self, event_type: str, payload: dict[str, Any], timestamp: datetime
    ) -> None:
        await self.ws_manager.broadcast_json(
            {
                "type": event_type,
                "timestamp": timestamp.isoformat(),
                "payload": payload,
            }
        )

    async def evaluate_rule(
        self,
        rule: AutomationRule,
        latest_by_device: dict[str, TelemetryReading],
        *,
        now: datetime | None = None,
        force: bool = False,
    ) -> RuleEvaluationResult:
        eval_time = now or datetime.now(UTC)

        if not rule.enabled and not force:
            return RuleEvaluationResult(
                rule_id=rule.id,
                matched=False,
                message="Rule is disabled",
            )

        reading = latest_by_device.get(rule.source_device_id)
        if reading is None or rule.metric not in reading.metrics:
            return RuleEvaluationResult(
                rule_id=rule.id,
                matched=False,
                message=f"No reading for {rule.source_device_id}.{rule.metric}",
            )

        current_value = reading.metrics[rule.metric]
        if not compare(current_value, rule.operator, rule.threshold):
            return RuleEvaluationResult(
                rule_id=rule.id,
                matched=False,
                message=(
                    f"{rule.source_device_id}.{rule.metric}={current_value} "
                    f"did not match {rule.operator} {rule.threshold}"
                ),
            )

        if not force and rule.last_triggered_at is not None:
            elapsed = (eval_time - rule.last_triggered_at).total_seconds()
            if elapsed < rule.cooldown_seconds:
                return RuleEvaluationResult(
                    rule_id=rule.id,
                    matched=True,
                    in_cooldown=True,
                    message=f"In cooldown ({int(rule.cooldown_seconds - elapsed)}s remaining)",
                )

        interlock_error = self._check_interlocks(rule, latest_by_device)
        if interlock_error is not None:
            alert, is_new = await self._create_or_dedup_alert(
                rule=rule,
                severity="critical",
                title=f"Interlock Blocked: {rule.name}",
                message=interlock_error,
                metric_value=current_value,
                interlock_blocked=True,
                now=eval_time,
            )
            await self._mark_triggered(rule, eval_time)
            await self._broadcast(
                "command.status",
                {
                    "rule_id": rule.id,
                    "device_id": rule.target_device_id,
                    "action": rule.action,
                    "status": "BLOCKED",
                    "message": interlock_error,
                },
                eval_time,
            )
            if is_new:
                await self._broadcast("alert.triggered", alert.model_dump(mode="json"), eval_time)

            return RuleEvaluationResult(
                rule_id=rule.id,
                matched=True,
                interlock_blocked=True,
                command_status="BLOCKED",
                message=interlock_error,
                alert=alert,
            )

        command_status: str | None = None
        command_msg = f"Alert rule '{rule.name}' triggered"

        if rule.target_device_id and rule.action:
            command_status, command_msg = await self.command_dispatcher(
                rule.target_device_id,
                rule.action,
                rule.action_value,
            )
            await self._broadcast(
                "command.status",
                {
                    "rule_id": rule.id,
                    "device_id": rule.target_device_id,
                    "action": rule.action,
                    "status": command_status,
                    "message": command_msg,
                },
                eval_time,
            )

        alert_msg = (
            f"{rule.source_device_id}.{rule.metric}={current_value} "
            f"({rule.operator} {rule.threshold}). {command_msg}"
        )
        alert, is_new = await self._create_or_dedup_alert(
            rule=rule,
            severity=rule.severity,
            title=rule.name,
            message=alert_msg,
            metric_value=current_value,
            interlock_blocked=False,
            now=eval_time,
        )
        await self._mark_triggered(rule, eval_time)

        if is_new:
            await self._broadcast("alert.triggered", alert.model_dump(mode="json"), eval_time)

        return RuleEvaluationResult(
            rule_id=rule.id,
            matched=True,
            command_status=command_status,
            message=command_msg,
            alert=alert,
        )

    async def evaluate_batch(
        self,
        readings: list[TelemetryReading],
        latest_by_device: dict[str, TelemetryReading],
    ) -> list[RuleEvaluationResult]:
        source_ids = {r.device_id for r in readings}
        results: list[RuleEvaluationResult] = []
        for rule in self.list_rules():
            if rule.enabled and rule.source_device_id in source_ids:
                res = await self.evaluate_rule(rule, latest_by_device)
                if res.matched:
                    results.append(res)
        return results
