"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/components/auth/AuthProvider";
import type { ClockState, FaultType } from "@/components/simulator/types";

interface SimulatorDrawerProps {
  open: boolean;
  onClose: () => void;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8010";

const SPEED_OPTIONS = [1, 10, 60] as const;

const DEVICE_OPTIONS = [
  "soil-north-01",
  "cistern-01",
  "irrig-north-01",
  "gh-alpha-01",
  "silo-01",
] as const;

export function SimulatorDrawer({ open, onClose }: SimulatorDrawerProps) {
  const { token } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [clock, setClock] = useState<ClockState | null>(null);
  const [offlineTarget, setOfflineTarget] = useState<string>("soil-north-01");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const loadClock = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/v1/sim/clock`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Clock returned HTTP ${res.status}`);
      const data = (await res.json()) as ClockState;
      setClock(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load simulator clock",
      );
    }
  }, [token]);

  useEffect(() => {
    if (!open) return;
    void loadClock();
    const timer = setInterval(() => void loadClock(), 2000);
    return () => clearInterval(timer);
  }, [open, loadClock]);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  async function updateClock(patch: { paused?: boolean; time_scale?: number }) {
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/sim/clock`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error(`Clock update failed (HTTP ${res.status})`);
      const data = (await res.json()) as ClockState;
      setClock(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Clock update failed");
    } finally {
      setBusy(false);
    }
  }

  async function toggleFault(
    faultType: FaultType,
    targetId: string,
    active: boolean,
  ) {
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/sim/faults`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fault_type: faultType,
          target_id: targetId,
          active,
        }),
      });
      if (!res.ok) throw new Error(`Fault injection failed (HTTP ${res.status})`);
      await loadClock();
      setFeedback(
        faultType === "cistern_refill"
          ? "Main cistern refilled to 95%."
          : `${faultType} (${targetId}) ${active ? "activated" : "cleared"}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fault call failed");
    } finally {
      setBusy(false);
    }
  }

  async function runClosedLoopPipeLeakDemo() {
    if (!token) return;
    setBusy(true);
    setFeedback(null);
    setError(null);
    try {
      await fetch(`${API_URL}/api/v1/sim/faults`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fault_type: "pipe_leak",
          target_id: "irrig-north-01",
          active: true,
        }),
      });
      await fetch(`${API_URL}/api/v1/devices/irrig-north-01/commands`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: "open_valve" }),
      });
      await loadClock();
      setFeedback(
        "Injected pipe leak & opened valve! Watch /rules, /map, or /telemetry as the rules engine detects 85 L/min and auto-closes the valve within ~2s.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo scenario failed");
    } finally {
      setBusy(false);
    }
  }

  async function resetClockAndClearAll() {
    if (!token || !clock) return;
    setBusy(true);
    setError(null);
    try {
      for (const entry of clock.active_faults) {
        const idx = entry.indexOf(":");
        if (idx === -1) continue;
        const faultType = entry.slice(0, idx) as FaultType;
        const targetId = entry.slice(idx + 1);
        await fetch(`${API_URL}/api/v1/sim/faults`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            fault_type: faultType,
            target_id: targetId,
            active: false,
          }),
        });
      }
      await updateClock({ paused: false, time_scale: 1 });
      setFeedback("Clock reset to 1x and all faults cleared.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  }

  if (!mounted || !open) return null;

  const activeFaults = clock?.active_faults ?? [];
  const hasFault = (ft: FaultType, target: string) =>
    activeFaults.includes(`${ft}:${target}`);

  const drawerContent = (
    <div
      className="fixed inset-0 z-[999] flex justify-end bg-black/60 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Demo Simulator Controls"
        onClick={(e) => e.stopPropagation()}
        className="relative z-[1000] flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-[#22313f] bg-[#121b24] p-6 shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-[#22313f] pb-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              Admin God Mode
            </p>
            <h2 className="mt-0.5 text-lg font-semibold text-slate-100">
              Demo Simulator Controls
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#22313f] bg-[#0b1117] px-2.5 py-1 text-xs text-slate-300 hover:border-slate-500"
          >
            Close
          </button>
        </header>

        <div className="mt-5 space-y-6 text-xs">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-rose-300">
              {error}
            </div>
          )}

          {feedback && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-emerald-300">
              {feedback}
            </div>
          )}

          {/* Section 1: Simulation Clock */}
          <section className="space-y-3 rounded-xl border border-[#22313f] bg-[#0b1117] p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold uppercase tracking-wider text-slate-400">
                Simulation Clock
              </h3>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                  clock?.paused
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                    : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {clock?.paused ? "PAUSED" : `RUNNING · ${clock?.time_scale ?? 1}x`}
              </span>
            </div>

            <p className="tabular-nums font-mono text-sm text-slate-100">
              {clock ? new Date(clock.sim_time).toLocaleString() : "Loading..."}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || !clock}
                onClick={() => void updateClock({ paused: !clock?.paused })}
                className="rounded-md border border-[#22313f] bg-[#121b24] px-3 py-1.5 font-medium text-slate-200 hover:border-slate-500 disabled:opacity-50"
              >
                {clock?.paused ? "Resume" : "Pause"}
              </button>

              {SPEED_OPTIONS.map((speed) => {
                const active = clock?.time_scale === speed;
                return (
                  <button
                    key={speed}
                    type="button"
                    disabled={busy}
                    onClick={() => void updateClock({ time_scale: speed })}
                    className={`tabular-nums rounded-md border px-3 py-1.5 font-medium transition ${
                      active
                        ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                        : "border-[#22313f] bg-[#121b24] text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {speed}x
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 2: One-Click Demo Scenarios */}
          <section className="space-y-2.5 rounded-xl border border-[#22313f] bg-[#0b1117] p-4">
            <h3 className="font-semibold uppercase tracking-wider text-slate-400">
              One-Click Demo Scenarios
            </h3>

            <button
              type="button"
              disabled={busy}
              onClick={() => void runClosedLoopPipeLeakDemo()}
              className="w-full rounded-lg bg-rose-600 px-3.5 py-2 text-left font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
            >
              Simulate Closed-Loop Pipe Leak
              <span className="mt-0.5 block text-[11px] font-normal text-rose-100">
                Injects leak + opens valve → Rules Engine auto-shuts valve &amp; raises critical alert
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void toggleFault("cistern_refill", "cistern-01", true)
              }
              className="w-full rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-left font-semibold text-sky-300 transition hover:bg-sky-500/25 disabled:opacity-50"
            >
              Refill Main Cistern (95%)
            </button>

            <button
              type="button"
              disabled={busy || !clock}
              onClick={() => void resetClockAndClearAll()}
              className="w-full rounded-lg border border-[#22313f] bg-[#121b24] px-3.5 py-2 text-left font-medium text-slate-200 transition hover:border-slate-500 disabled:opacity-50"
            >
              Reset Clock (1x) &amp; Clear All Faults
            </button>
          </section>

          {/* Section 3: Fault Injection Toggles */}
          <section className="space-y-3 rounded-xl border border-[#22313f] bg-[#0b1117] p-4">
            <h3 className="font-semibold uppercase tracking-wider text-slate-400">
              Fault Injection Toggles
            </h3>

            <div className="space-y-2">
              {(
                [
                  {
                    label: "Pipe Leak (irrig-north-01)",
                    fault: "pipe_leak",
                    target: "irrig-north-01",
                  },
                  {
                    label: "Heatwave (+12°C Ambient)",
                    fault: "heatwave",
                    target: "farm",
                  },
                  {
                    label: "Pump Failure (irrig-north-01)",
                    fault: "pump_failure",
                    target: "irrig-north-01",
                  },
                ] as const
              ).map((item) => {
                const isActive = hasFault(item.fault, item.target);
                return (
                  <button
                    key={`${item.fault}:${item.target}`}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void toggleFault(item.fault, item.target, !isActive)
                    }
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 font-medium transition ${
                      isActive
                        ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                        : "border-[#22313f] bg-[#121b24] text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    <span>{item.label}</span>
                    <span>{isActive ? "ACTIVE" : "OFF"}</span>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-[#22313f] pt-3">
              <p className="mb-1.5 font-medium text-slate-300">
                Sensor Offline Fault
              </p>
              <div className="flex gap-2">
                <select
                  aria-label="Target device for sensor offline fault"
                  value={offlineTarget}
                  onChange={(e) => setOfflineTarget(e.target.value)}
                  className="flex-1 rounded-md border border-[#22313f] bg-[#121b24] px-2.5 py-1.5 text-slate-100"
                >
                  {DEVICE_OPTIONS.map((dev) => (
                    <option key={dev} value={dev}>
                      {dev}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const isActive = hasFault("sensor_offline", offlineTarget);
                    void toggleFault(
                      "sensor_offline",
                      offlineTarget,
                      !isActive,
                    );
                  }}
                  className="rounded-md border border-[#22313f] bg-[#121b24] px-3 py-1.5 font-medium text-slate-200 hover:border-slate-500 disabled:opacity-50"
                >
                  {hasFault("sensor_offline", offlineTarget)
                    ? "Restore"
                    : "Take Offline"}
                </button>
              </div>
            </div>

            {activeFaults.length > 0 && (
              <div className="border-t border-[#22313f] pt-3">
                <p className="mb-2 text-[11px] uppercase tracking-wider text-slate-400">
                  Active Faults ({activeFaults.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeFaults.map((entry) => {
                    const idx = entry.indexOf(":");
                    const ft = entry.slice(0, idx) as FaultType;
                    const target = entry.slice(idx + 1);
                    return (
                      <button
                        key={entry}
                        type="button"
                        disabled={busy}
                        onClick={() => void toggleFault(ft, target, false)}
                        className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[11px] text-rose-300 hover:bg-rose-500/25"
                      >
                        {entry} ×
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );

  return createPortal(drawerContent, document.body);
}
