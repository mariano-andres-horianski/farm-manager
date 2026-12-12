"use client";

import { useState } from "react";
import type {
  AlertSeverity,
  AutomationRuleCreate,
  RuleOperator,
} from "@/components/rules/types";

interface RuleBuilderFormProps {
  onCreateRule: (rule: AutomationRuleCreate) => Promise<void>;
  onCancel: () => void;
}

const DEVICE_METRICS: Record<string, string[]> = {
  "soil-north-01": ["moisture_pct", "temp_c", "ph", "ec_ms_cm"],
  "cistern-01": ["level_pct", "volume_l"],
  "irrig-north-01": ["flow_l_min", "total_liters", "power_watts"],
  "gh-alpha-01": ["temp_c", "humidity_pct", "co2_ppm"],
  "silo-01": ["fill_pct", "temp_c", "humidity_pct"],
};

const TARGET_ACTIONS = [
  { label: "Alert Only (No Actuator)", target: "", action: "", value: null },
  {
    label: "Open Irrigation Valve (irrig-north-01)",
    target: "irrig-north-01",
    action: "open_valve",
    value: null,
  },
  {
    label: "Close Irrigation Valve (irrig-north-01)",
    target: "irrig-north-01",
    action: "close_valve",
    value: null,
  },
  {
    label: "Turn ON Greenhouse Vent (gh-alpha-01)",
    target: "gh-alpha-01",
    action: "set_vent",
    value: true,
  },
  {
    label: "Turn ON Greenhouse Heater (gh-alpha-01)",
    target: "gh-alpha-01",
    action: "set_heater",
    value: true,
  },
  {
    label: "Turn ON Greenhouse CO₂ (gh-alpha-01)",
    target: "gh-alpha-01",
    action: "set_co2_injector",
    value: true,
  },
] as const;

export function RuleBuilderForm({
  onCreateRule,
  onCancel,
}: RuleBuilderFormProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sourceDevice, setSourceDevice] = useState("soil-north-01");
  const [metric, setMetric] = useState("moisture_pct");
  const [operator, setOperator] = useState<RuleOperator>("<");
  const [threshold, setThreshold] = useState("28");
  const [actionIdx, setActionIdx] = useState(1);
  const [cooldownSeconds, setCooldownSeconds] = useState("120");
  const [severity, setSeverity] = useState<AlertSeverity>("warning");
  const [includeCisternGuard, setIncludeCisternGuard] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const metricsForSource = DEVICE_METRICS[sourceDevice] ?? ["moisture_pct"];

  function handleSourceChange(nextDevice: string) {
    setSourceDevice(nextDevice);
    const nextMetrics = DEVICE_METRICS[nextDevice] ?? [];
    if (nextMetrics.length > 0) {
      setMetric(nextMetrics[0]);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    const chosenAction = TARGET_ACTIONS[actionIdx] ?? TARGET_ACTIONS[0];
    setSubmitting(true);
    try {
      await onCreateRule({
        name: name.trim(),
        description: description.trim(),
        enabled: true,
        source_device_id: sourceDevice,
        metric,
        operator,
        threshold: Number(threshold) || 0,
        target_device_id: chosenAction.target || null,
        action: chosenAction.action || null,
        action_value: chosenAction.value,
        cooldown_seconds: Math.max(0, Number(cooldownSeconds) || 0),
        severity,
        interlocks:
          includeCisternGuard && chosenAction.action === "open_valve"
            ? [
                {
                  device_id: "cistern-01",
                  metric: "level_pct",
                  operator: ">=",
                  threshold: 15,
                },
              ]
            : [],
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="rounded-xl border border-emerald-500/30 bg-[#121b24] p-6"
    >
      <div className="flex items-center justify-between border-b border-[#22313f] pb-3">
        <h2 className="text-base font-semibold text-slate-100">
          New IF-THEN Automation Rule
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-slate-400 hover:text-slate-200"
        >
          Cancel
        </button>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs text-slate-300">
          Rule Name
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Low Soil Emergency Watering"
            className="mt-1 w-full rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-2 text-sm text-slate-100"
          />
        </label>

        <label className="text-xs text-slate-300">
          Source Device
          <select
            value={sourceDevice}
            onChange={(e) => handleSourceChange(e.target.value)}
            className="mt-1 w-full rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-2 text-sm text-slate-100"
          >
            {Object.keys(DEVICE_METRICS).map((dev) => (
              <option key={dev} value={dev}>
                {dev}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs text-slate-300">
          Metric
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
            className="mt-1 w-full rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-2 text-sm text-slate-100"
          >
            {metricsForSource.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-slate-300">
            Operator
            <select
              value={operator}
              onChange={(e) => setOperator(e.target.value as RuleOperator)}
              className="mt-1 w-full rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-2 text-sm text-slate-100"
            >
              <option value="<">&lt;</option>
              <option value="<=">&lt;=</option>
              <option value=">">&gt;</option>
              <option value=">=">&gt;=</option>
              <option value="==">==</option>
            </select>
          </label>

          <label className="text-xs text-slate-300">
            Threshold
            <input
              type="number"
              step="any"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="tabular-nums mt-1 w-full rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-2 text-sm text-slate-100"
            />
          </label>
        </div>

        <label className="text-xs text-slate-300">
          Action
          <select
            value={actionIdx}
            onChange={(e) => setActionIdx(Number(e.target.value))}
            className="mt-1 w-full rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-2 text-sm text-slate-100"
          >
            {TARGET_ACTIONS.map((opt, idx) => (
              <option key={opt.label} value={idx}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-slate-300">
            Cooldown (s)
            <input
              type="number"
              min={0}
              value={cooldownSeconds}
              onChange={(e) => setCooldownSeconds(e.target.value)}
              className="tabular-nums mt-1 w-full rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-2 text-sm text-slate-100"
            />
          </label>

          <label className="text-xs text-slate-300">
            Severity
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as AlertSeverity)}
              className="mt-1 w-full rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-2 text-sm text-slate-100"
            >
              <option value="info">info</option>
              <option value="warning">warning</option>
              <option value="critical">critical</option>
            </select>
          </label>
        </div>
      </div>

      <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description..."
            className="w-72 rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-1.5 text-xs text-slate-100"
          />
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={includeCisternGuard}
              onChange={(e) => setIncludeCisternGuard(e.target.checked)}
              className="rounded border-[#22313f] bg-[#0b1117]"
            />
            Enforce Cistern ≥ 15% safety interlock
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
        >
          {submitting ? "Saving..." : "Create Rule"}
        </button>
      </div>
    </form>
  );
}
