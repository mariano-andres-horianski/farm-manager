"use client";

import { useState } from "react";
import type { Alert, AlertSeverity, AlertStatus } from "@/components/rules/types";

interface AlertCenterPanelProps {
  alerts: Alert[];
  busyAlertId: string | null;
  onAcknowledge: (alertId: string, note: string) => Promise<void>;
  onResolve: (alertId: string, note: string) => Promise<void>;
}

const SEVERITY_BADGE: Record<AlertSeverity, string> = {
  critical: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  warning: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  info: "border-sky-500/40 bg-sky-500/15 text-sky-300",
};

const STATUS_BADGE: Record<AlertStatus, string> = {
  OPEN: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  ACKNOWLEDGED: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  RESOLVED: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
};

export function AlertCenterPanel({
  alerts,
  busyAlertId,
  onAcknowledge,
  onResolve,
}: AlertCenterPanelProps) {
  const [statusFilter, setStatusFilter] = useState<AlertStatus | "ALL">("ALL");
  const [severityFilter, setSeverityFilter] = useState<AlertSeverity | "ALL">(
    "ALL",
  );
  const [notes, setNotes] = useState<Record<string, string>>({});

  const filtered = alerts.filter((alert) => {
    if (statusFilter !== "ALL" && alert.status !== statusFilter) return false;
    if (severityFilter !== "ALL" && alert.severity !== severityFilter)
      return false;
    return true;
  });

  return (
    <section className="rounded-xl border border-[#22313f] bg-[#121b24] p-6">
      <div className="flex flex-col justify-between gap-3 border-b border-[#22313f] pb-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Alert Center ({filtered.length})
          </h2>
          <p className="text-xs text-slate-400">
            Deduplicated incidents · OPEN → ACKNOWLEDGED → RESOLVED
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <select
            aria-label="Filter alerts by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as AlertStatus | "ALL")
            }
            className="rounded-md border border-[#22313f] bg-[#0b1117] px-2.5 py-1.5 text-slate-200"
          >
            <option value="ALL">All Statuses</option>
            <option value="OPEN">OPEN</option>
            <option value="ACKNOWLEDGED">ACKNOWLEDGED</option>
            <option value="RESOLVED">RESOLVED</option>
          </select>

          <select
            aria-label="Filter alerts by severity"
            value={severityFilter}
            onChange={(e) =>
              setSeverityFilter(e.target.value as AlertSeverity | "ALL")
            }
            className="rounded-md border border-[#22313f] bg-[#0b1117] px-2.5 py-1.5 text-slate-200"
          >
            <option value="ALL">All Severities</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-lg border border-[#22313f] bg-[#0b1117] p-6 text-center text-sm text-slate-400">
            No alerts match the current filter. Trigger a threshold or fault in the simulator to test.
          </div>
        ) : (
          filtered.map((alert) => {
            const isBusy = busyAlertId === alert.id;
            const noteValue = notes[alert.id] ?? "";

            return (
              <article
                key={alert.id}
                className={`rounded-lg border p-4 ${
                  alert.severity === "critical" && alert.status !== "RESOLVED"
                    ? "border-rose-500/40 bg-rose-950/15"
                    : "border-[#22313f] bg-[#0b1117]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium uppercase ${SEVERITY_BADGE[alert.severity]}`}
                      >
                        {alert.severity}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[alert.status]}`}
                      >
                        {alert.status}
                      </span>
                      {alert.interlock_blocked && (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                          Interlock Blocked
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-slate-100">
                      {alert.title}
                    </h3>
                  </div>

                  <span className="tabular-nums text-[11px] text-slate-400">
                    {new Date(alert.created_at).toLocaleTimeString()}
                  </span>
                </div>

                <p className="mt-1.5 text-xs text-slate-300">{alert.message}</p>

                <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-slate-400">
                  <span>Device: {alert.device_id}</span>
                  {alert.metric_value !== null && alert.threshold !== null && (
                    <span className="tabular-nums">
                      Reading: {alert.metric_value} (Threshold: {alert.threshold})
                    </span>
                  )}
                </div>

                {alert.ack_note && (
                  <p className="mt-2 rounded border border-[#22313f] bg-[#121b24] px-2.5 py-1.5 text-xs text-slate-300">
                    Note: {alert.ack_note}
                  </p>
                )}

                {alert.status !== "RESOLVED" && (
                  <div className="mt-3 flex flex-col gap-2 border-t border-[#22313f] pt-3 sm:flex-row">
                    <input
                      type="text"
                      value={noteValue}
                      onChange={(e) =>
                        setNotes((prev) => ({
                          ...prev,
                          [alert.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional operator note..."
                      className="flex-1 rounded-md border border-[#22313f] bg-[#121b24] px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500"
                    />
                    <div className="flex gap-2">
                      {alert.status === "OPEN" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void onAcknowledge(alert.id, noteValue)}
                          className="rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
                        >
                          Acknowledge
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onResolve(alert.id, noteValue)}
                        className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50"
                      >
                        Resolve
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
