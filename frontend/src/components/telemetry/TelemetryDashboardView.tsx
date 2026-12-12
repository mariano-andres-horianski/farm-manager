"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { TelemetryDeviceTable } from "@/components/telemetry/TelemetryDeviceTable";
import { TelemetryKpiBar } from "@/components/telemetry/TelemetryKpiBar";
import { TelemetryTimeSeriesChart } from "@/components/telemetry/TelemetryTimeSeriesChart";
import type {
  TelemetryHistoryResponse,
  TelemetryPoint,
  TelemetrySummaryResponse,
  TimeWindow,
} from "@/components/telemetry/types";
import { ServiceAlertBanner } from "@/components/ui/ServiceAlertBanner";
import { useTelemetryStream } from "@/hooks/useTelemetryStream";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8010";

const TIME_WINDOWS: readonly TimeWindow[] = ["5m", "15m", "1h", "6h", "24h"];

const DEFAULT_DEVICE_ORDER = [
  "soil-north-01",
  "cistern-01",
  "irrig-north-01",
  "gh-alpha-01",
  "silo-01",
];

export function TelemetryDashboardView() {
  const { token, user } = useAuth();
  const { latestByDevice, lastBatch, connectionState } = useTelemetryStream();

  const [selectedDeviceId, setSelectedDeviceId] =
    useState<string>("soil-north-01");
  const [windowRange, setWindowRange] = useState<TimeWindow>("15m");
  const [selectedMetric, setSelectedMetric] = useState<string>("moisture_pct");

  const [summary, setSummary] = useState<TelemetrySummaryResponse | null>(null);
  const [historyPoints, setHistoryPoints] = useState<TelemetryPoint[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const orderedReadings = useMemo(() => {
    const entries = Object.values(latestByDevice);
    return entries.sort((a, b) => {
      const idxA = DEFAULT_DEVICE_ORDER.indexOf(a.device_id);
      const idxB = DEFAULT_DEVICE_ORDER.indexOf(b.device_id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.device_id.localeCompare(b.device_id);
    });
  }, [latestByDevice]);

  const deviceIds = useMemo(() => {
    if (orderedReadings.length > 0) {
      return orderedReadings.map((r) => r.device_id);
    }
    if (user?.role === "field_operator") {
      return ["soil-north-01", "irrig-north-01", "gh-alpha-01"];
    }
    return DEFAULT_DEVICE_ORDER;
  }, [orderedReadings, user?.role]);

  useEffect(() => {
    if (deviceIds.length > 0 && !deviceIds.includes(selectedDeviceId)) {
      setSelectedDeviceId(deviceIds[0]);
    }
  }, [deviceIds, selectedDeviceId]);

  const activeDeviceReading = latestByDevice[selectedDeviceId];
  const availableMetrics = useMemo(() => {
    if (activeDeviceReading) {
      return Object.keys(activeDeviceReading.metrics);
    }
    const lastPoint = historyPoints[historyPoints.length - 1];
    return lastPoint ? Object.keys(lastPoint.metrics) : [];
  }, [activeDeviceReading, historyPoints]);

  useEffect(() => {
    if (
      availableMetrics.length > 0 &&
      !availableMetrics.includes(selectedMetric)
    ) {
      setSelectedMetric(availableMetrics[0]);
    }
  }, [availableMetrics, selectedMetric]);

  const fetchSummary = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/v1/telemetry/summary`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Summary returned HTTP ${res.status}`);
      const data = (await res.json()) as TelemetrySummaryResponse;
      setSummary(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load telemetry summary",
      );
    }
  }, [token]);

  const fetchHistory = useCallback(async () => {
    if (!token) return;
    setHistoryLoading(true);
    try {
      const params = new URLSearchParams({
        device_id: selectedDeviceId,
        window: windowRange,
        limit: "240",
      });
      const res = await fetch(
        `${API_URL}/api/v1/telemetry/history?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) throw new Error(`History returned HTTP ${res.status}`);
      const data = (await res.json()) as TelemetryHistoryResponse;
      setHistoryPoints(data.points);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load telemetry history",
      );
    } finally {
      setHistoryLoading(false);
    }
  }, [selectedDeviceId, token, windowRange]);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  useEffect(() => {
    void fetchSummary();
    const timer = setInterval(() => void fetchSummary(), 5000);
    return () => clearInterval(timer);
  }, [fetchSummary]);

  // Append incoming WebSocket readings for the active device in real time
  useEffect(() => {
    if (lastBatch.length === 0) return;

    const matching = lastBatch.filter((r) => r.device_id === selectedDeviceId);
    if (matching.length > 0) {
      setHistoryPoints((prev) => {
        const next = [...prev];
        for (const item of matching) {
          const exists = next.some((p) => p.recorded_at === item.recorded_at);
          if (!exists) {
            next.push({
              recorded_at: item.recorded_at,
              status: item.status,
              metrics: item.metrics,
            });
          }
        }
        return next.slice(-240);
      });
    }

    void fetchSummary();
  }, [lastBatch, selectedDeviceId, fetchSummary]);

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-[#22313f] bg-[#121b24] p-6 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100">
            Real-Time Telemetry &amp; History
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Streaming WebSocket updates persisted to PostgreSQL + TimescaleDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Time window"
            className="inline-flex rounded-lg border border-[#22313f] bg-[#0b1117] p-1"
          >
            {TIME_WINDOWS.map((win) => (
              <button
                key={win}
                type="button"
                onClick={() => setWindowRange(win)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  windowRange === win
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {win}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && <ServiceAlertBanner error={error} />}

      <TelemetryKpiBar summary={summary} connectionState={connectionState} />

      <div className="flex flex-wrap gap-2">
        {deviceIds.map((id) => {
          const active = id === selectedDeviceId;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSelectedDeviceId(id)}
              className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition ${
                active
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : "border-[#22313f] bg-[#121b24] text-slate-300 hover:border-slate-500"
              }`}
            >
              {id}
            </button>
          );
        })}
      </div>

      <TelemetryTimeSeriesChart
        deviceId={selectedDeviceId}
        points={historyPoints}
        availableMetrics={availableMetrics}
        selectedMetric={selectedMetric}
        onSelectMetric={setSelectedMetric}
        loading={historyLoading}
      />

      <TelemetryDeviceTable
        readings={orderedReadings}
        selectedDeviceId={selectedDeviceId}
        onSelectDevice={setSelectedDeviceId}
      />
    </div>
  );
}
