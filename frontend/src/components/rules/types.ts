export type RuleOperator = "<" | "<=" | ">" | ">=" | "==";

export type AlertSeverity = "info" | "warning" | "critical";

export type AlertStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED";

export interface RuleInterlock {
  device_id: string;
  metric: string;
  operator: RuleOperator;
  threshold: number;
}

export interface AutomationRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  source_device_id: string;
  metric: string;
  operator: RuleOperator;
  threshold: number;
  target_device_id: string | null;
  action: string | null;
  action_value: boolean | number | string | null;
  cooldown_seconds: number;
  severity: AlertSeverity;
  interlocks: RuleInterlock[];
  last_triggered_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutomationRuleCreate {
  name: string;
  description: string;
  enabled: boolean;
  source_device_id: string;
  metric: string;
  operator: RuleOperator;
  threshold: number;
  target_device_id: string | null;
  action: string | null;
  action_value: boolean | number | string | null;
  cooldown_seconds: number;
  severity: AlertSeverity;
  interlocks: RuleInterlock[];
}

export interface Alert {
  id: string;
  rule_id: string;
  device_id: string;
  severity: AlertSeverity;
  status: AlertStatus;
  title: string;
  message: string;
  metric_value: number | null;
  threshold: number | null;
  interlock_blocked: boolean;
  ack_note: string | null;
  acknowledged_at: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RuleEvaluationResult {
  rule_id: string;
  matched: boolean;
  in_cooldown: boolean;
  interlock_blocked: boolean;
  command_status: string | null;
  message: string;
  alert: Alert | null;
}

export interface CommandEvent {
  timestamp: string;
  rule_id: string;
  device_id: string | null;
  action: string | null;
  status: string;
  message: string;
}
