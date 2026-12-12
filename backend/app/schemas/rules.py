"""Pydantic v2 schemas for IF-THEN automation rules and alert lifecycle."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

RuleOperator = Literal["<", "<=", ">", ">=", "=="]
AlertSeverity = Literal["info", "warning", "critical"]
AlertStatus = Literal["OPEN", "ACKNOWLEDGED", "RESOLVED"]


class RuleInterlock(BaseModel):
    device_id: str
    metric: str
    operator: RuleOperator
    threshold: float


class AutomationRuleCreate(BaseModel):
    id: str | None = None
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=300)
    enabled: bool = True
    source_device_id: str
    metric: str
    operator: RuleOperator
    threshold: float
    target_device_id: str | None = None
    action: str | None = None
    action_value: bool | float | str | None = None
    cooldown_seconds: int = Field(default=300, ge=0, le=86400)
    severity: AlertSeverity = "warning"
    interlocks: list[RuleInterlock] = Field(default_factory=list)


class AutomationRuleUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=300)
    enabled: bool | None = None
    operator: RuleOperator | None = None
    threshold: float | None = None
    target_device_id: str | None = None
    action: str | None = None
    action_value: bool | float | str | None = None
    cooldown_seconds: int | None = Field(default=None, ge=0, le=86400)
    severity: AlertSeverity | None = None
    interlocks: list[RuleInterlock] | None = None


class AutomationRule(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    description: str
    enabled: bool
    source_device_id: str
    metric: str
    operator: RuleOperator
    threshold: float
    target_device_id: str | None = None
    action: str | None = None
    action_value: bool | float | str | None = None
    cooldown_seconds: int
    severity: AlertSeverity
    interlocks: list[RuleInterlock] = Field(default_factory=list)
    last_triggered_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class Alert(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    rule_id: str
    device_id: str
    severity: AlertSeverity
    status: AlertStatus
    title: str
    message: str
    metric_value: float | None = None
    threshold: float | None = None
    interlock_blocked: bool = False
    ack_note: str | None = None
    acknowledged_at: datetime | None = None
    resolved_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class AlertActionRequest(BaseModel):
    note: str | None = Field(default=None, max_length=300)


class RuleEvaluationResult(BaseModel):
    rule_id: str
    matched: bool
    in_cooldown: bool = False
    interlock_blocked: bool = False
    command_status: str | None = None
    message: str
    alert: Alert | None = None
