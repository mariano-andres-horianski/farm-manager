"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AlertCenterPanel } from "@/components/rules/AlertCenterPanel";
import { RuleBuilderForm } from "@/components/rules/RuleBuilderForm";
import { RuleListPanel } from "@/components/rules/RuleListPanel";
import type {
  Alert,
  AutomationRule,
  AutomationRuleCreate,
  CommandEvent,
  RuleEvaluationResult,
} from "@/components/rules/types";
import { ServiceAlertBanner } from "@/components/ui/ServiceAlertBanner";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8010";
const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8010/ws/telemetry";

export function RulesAndAlertsView() {
  const { token, user } = useAuth();
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [commands, setCommands] = useState<CommandEvent[]>([]);
  const [evalResults, setEvalResults] = useState<
    Record<string, RuleEvaluationResult>
  >({});
  const [showBuilder, setShowBuilder] = useState(false);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canManageRules =
    user?.role === "admin" || user?.role === "agronomist";

  const fetchAll = useCallback(async () => {
    if (!token) return;
    try {
      const authHeaders = { Authorization: `Bearer ${token}` };
      const [rulesRes, alertsRes] = await Promise.all([
        fetch(`${API_URL}/api/v1/rules`, { headers: authHeaders }),
        fetch(`${API_URL}/api/v1/alerts`, { headers: authHeaders }),
      ]);
      if (!rulesRes.ok || !alertsRes.ok) {
        throw new Error("Backend rules/alerts endpoint returned an error");
      }
      const [rulesData, alertsData]: [AutomationRule[], Alert[]] =
        await Promise.all([rulesRes.json(), alertsRes.json()]);
      setRules(rulesData);
      setAlerts(alertsData);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load rules and alerts",
      );
    }
  }, [token]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      if (disposed) return;
      try {
        socket = new WebSocket(WS_URL);
      } catch {
        timer = setTimeout(connect, 3000);
        return;
      }

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            timestamp: string;
            payload: Record<string, unknown>;
          };

          if (msg.type === "alert.triggered" || msg.type === "alert.updated") {
            const incoming = msg.payload as unknown as Alert;
            setAlerts((prev) => {
              const filtered = prev.filter((a) => a.id !== incoming.id);
              return [incoming, ...filtered];
            });
          } else if (msg.type === "command.status") {
            const cmdPayload = msg.payload as Omit<CommandEvent, "timestamp">;
            setCommands((prev) =>
              [{ ...cmdPayload, timestamp: msg.timestamp }, ...prev].slice(0, 8),
            );
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      socket.onclose = () => {
        if (!disposed) {
          timer = setTimeout(connect, 3000);
        }
      };
    }

    connect();
    return () => {
      disposed = true;
      if (timer !== null) clearTimeout(timer);
      socket?.close();
    };
  }, []);

  async function handleCreateRule(payload: AutomationRuleCreate) {
    if (!token) return;
    const res = await fetch(`${API_URL}/api/v1/rules`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`Create rule failed: HTTP ${res.status}`);
    setShowBuilder(false);
    await fetchAll();
  }

  async function handleToggleEnabled(rule: AutomationRule) {
    if (!token) return;
    setBusyRuleId(rule.id);
    try {
      const res = await fetch(`${API_URL}/api/v1/rules/${rule.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ enabled: !rule.enabled }),
      });
      if (res.ok) await fetchAll();
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleEvaluateNow(ruleId: string) {
    if (!token) return;
    setBusyRuleId(ruleId);
    try {
      const res = await fetch(`${API_URL}/api/v1/rules/${ruleId}/evaluate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const result = (await res.json()) as RuleEvaluationResult;
        setEvalResults((prev) => ({ ...prev, [ruleId]: result }));
        await fetchAll();
      }
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    if (!token) return;
    setBusyRuleId(ruleId);
    try {
      const res = await fetch(`${API_URL}/api/v1/rules/${ruleId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) await fetchAll();
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleAcknowledge(alertId: string, note: string) {
    if (!token) return;
    setBusyAlertId(alertId);
    try {
      await fetch(`${API_URL}/api/v1/alerts/${alertId}/acknowledge`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ note: note.trim() || null }),
      });
      await fetchAll();
    } finally {
      setBusyAlertId(null);
    }
  }

  async function handleResolve(alertId: string, note: string) {
    if (!token) return;
    setBusyAlertId(alertId);
    try {
      await fetch(`${API_URL}/api/v1/alerts/${alertId}/resolve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ note: note.trim() || null }),
      });
      await fetchAll();
    } finally {
      setBusyAlertId(null);
    }
  }

  const openAlerts = alerts.filter((a) => a.status === "OPEN").length;
  const criticalOpen = alerts.filter(
    (a) => a.severity === "critical" && a.status !== "RESOLVED",
  ).length;
  const activeRules = rules.filter((r) => r.enabled).length;
  const interlockBlocks = alerts.filter(
    (a) => a.interlock_blocked && a.status !== "RESOLVED",
  ).length;

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-[#22313f] bg-[#121b24] p-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100">
            Automation Rules &amp; Alert Center
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Closed-loop IF-THEN rules, hardware dry-run safety interlocks, and live incident triage.
          </p>
        </div>

        {canManageRules && (
          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
          >
            {showBuilder ? "Close Builder" : "+ New Rule"}
          </button>
        )}
      </section>

      {error && <ServiceAlertBanner error={error} />}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
          <p className="text-xs uppercase tracking-wider text-slate-400">
            Open Alerts
          </p>
          <p className="tabular-nums mt-2 text-2xl font-semibold text-slate-100">
            {openAlerts}
          </p>
        </article>
        <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
          <p className="text-xs uppercase tracking-wider text-slate-400">
            Active Critical
          </p>
          <p
            className={`tabular-nums mt-2 text-2xl font-semibold ${
              criticalOpen > 0 ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            {criticalOpen}
          </p>
        </article>
        <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
          <p className="text-xs uppercase tracking-wider text-slate-400">
            Active Rules
          </p>
          <p className="tabular-nums mt-2 text-2xl font-semibold text-slate-100">
            {activeRules} / {rules.length}
          </p>
        </article>
        <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
          <p className="text-xs uppercase tracking-wider text-slate-400">
            Interlock Blocks
          </p>
          <p className="tabular-nums mt-2 text-2xl font-semibold text-amber-400">
            {interlockBlocks}
          </p>
        </article>
      </section>

      {canManageRules && showBuilder && (
        <RuleBuilderForm
          onCreateRule={handleCreateRule}
          onCancel={() => setShowBuilder(false)}
        />
      )}

      {commands.length > 0 && (
        <section className="rounded-xl border border-[#22313f] bg-[#121b24] p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Recent Command Dispatch Feed
          </h2>
          <ul className="mt-2 space-y-1 text-xs">
            {commands.map((cmd, idx) => (
              <li
                key={`${cmd.timestamp}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#22313f] bg-[#0b1117] px-3 py-1.5"
              >
                <span className="text-slate-200">
                  <span className="font-semibold">{cmd.status}</span> ·{" "}
                  {cmd.device_id ?? "alert"} · {cmd.message}
                </span>
                <span className="tabular-nums text-[11px] text-slate-400">
                  {new Date(cmd.timestamp).toLocaleTimeString()}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <AlertCenterPanel
          alerts={alerts}
          busyAlertId={busyAlertId}
          onAcknowledge={handleAcknowledge}
          onResolve={handleResolve}
        />
        <RuleListPanel
          rules={rules}
          canManageRules={canManageRules}
          busyRuleId={busyRuleId}
          evalResults={evalResults}
          onToggleEnabled={handleToggleEnabled}
          onEvaluateNow={handleEvaluateNow}
          onDeleteRule={handleDeleteRule}
        />
      </div>
    </div>
  );
}
