"use client";

import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TelemetryPoint } from "@/components/telemetry/types";
import { formatMetricValue, getMetricMeta } from "@/lib/metrics";

interface TelemetryTimeSeriesChartProps {
  deviceId: string;
  points: TelemetryPoint[];
  availableMetrics: string[];
  selectedMetric: string;
  onSelectMetric: (metric: string) => void;
  loading: boolean;
}

interface ChartDatum {
  timeLabel: string;
  recordedAt: string;
  value: number;
}

function formatAxisTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function TelemetryTimeSeriesChart({
  deviceId,
  points,
  availableMetrics,
  selectedMetric,
  onSelectMetric,
  loading,
}: TelemetryTimeSeriesChartProps) {
  const meta = getMetricMeta(selectedMetric);

  const chartData = useMemo<ChartDatum[]>(() => {
    const out: ChartDatum[] = [];
    for (const point of points) {
      const value = point.metrics[selectedMetric];
      if (typeof value === "number" && Number.isFinite(value)) {
        out.push({
          timeLabel: formatAxisTime(point.recorded_at),
          recordedAt: point.recorded_at,
          value,
        });
      }
    }
    return out;
  }, [points, selectedMetric]);

  const stats = useMemo(() => {
    if (chartData.length === 0) return null;
    const values = chartData.map((d) => d.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const avg = values.reduce((acc, v) => acc + v, 0) / values.length;
    const latest = values[values.length - 1];
    return { min, max, avg, latest };
  }, [chartData]);

  const gradientId = `telemetry-grad-${deviceId}-${selectedMetric}`;

  return (
    <section className="rounded-xl border border-[#22313f] bg-[#121b24] p-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#22313f] pb-4 md:flex-row md:items-center">
        <div>
          <p className="text-xs uppercase tracking-wider text-slate-400">
            {deviceId} · Time-Series Telemetry
          </p>
          <h2 className="mt-1 text-lg font-semibold text-slate-100">
            {meta.label} {meta.unit ? `(${meta.unit})` : ""}
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {availableMetrics.map((metric) => {
            const mMeta = getMetricMeta(metric);
            const active = metric === selectedMetric;
            return (
              <button
                key={metric}
                type="button"
                onClick={() => onSelectMetric(metric)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-[#22313f] bg-[#0b1117] text-slate-300 hover:border-slate-500"
                }`}
              >
                {mMeta.label}
              </button>
            );
          })}
        </div>
      </div>

      {stats && (
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-[#22313f] bg-[#0b1117] px-3 py-2">
            <dt className="text-[11px] uppercase text-slate-400">Latest</dt>
            <dd className="tabular-nums mt-0.5 text-sm font-semibold text-slate-100">
              {formatMetricValue(selectedMetric, stats.latest)}
            </dd>
          </div>
          <div className="rounded-lg border border-[#22313f] bg-[#0b1117] px-3 py-2">
            <dt className="text-[11px] uppercase text-slate-400">Min</dt>
            <dd className="tabular-nums mt-0.5 text-sm font-semibold text-slate-100">
              {formatMetricValue(selectedMetric, stats.min)}
            </dd>
          </div>
          <div className="rounded-lg border border-[#22313f] bg-[#0b1117] px-3 py-2">
            <dt className="text-[11px] uppercase text-slate-400">Average</dt>
            <dd className="tabular-nums mt-0.5 text-sm font-semibold text-slate-100">
              {formatMetricValue(selectedMetric, stats.avg)}
            </dd>
          </div>
          <div className="rounded-lg border border-[#22313f] bg-[#0b1117] px-3 py-2">
            <dt className="text-[11px] uppercase text-slate-400">Max</dt>
            <dd className="tabular-nums mt-0.5 text-sm font-semibold text-slate-100">
              {formatMetricValue(selectedMetric, stats.max)}
            </dd>
          </div>
        </dl>
      )}

      <div className="mt-6 h-[320px] w-full">
        {loading && chartData.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-[#22313f] bg-[#0b1117] text-sm text-slate-400">
            Loading telemetry history...
          </div>
        ) : chartData.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-[#22313f] bg-[#0b1117] text-sm text-slate-400">
            No telemetry points recorded for this device/window yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={meta.color} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={meta.color} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#22313f" strokeDasharray="3 3" />
              <XAxis
                dataKey="timeLabel"
                stroke="#8b9bb0"
                fontSize={11}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                stroke="#8b9bb0"
                fontSize={11}
                tickLine={false}
                width={56}
                domain={["auto", "auto"]}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#121b24",
                  borderColor: "#22313f",
                  borderRadius: "0.5rem",
                  fontSize: "12px",
                  color: "#e6edf3",
                }}
                formatter={(val) => [
                  `${val ?? ""} ${meta.unit}`.trim(),
                  meta.label,
                ]}
              />
              {meta.referenceThreshold !== undefined && (
                <ReferenceLine
                  y={meta.referenceThreshold}
                  stroke="#f43f5e"
                  strokeDasharray="4 4"
                  label={{
                    value: meta.referenceLabel ?? "",
                    position: "insideTopRight",
                    fill: "#fb7185",
                    fontSize: 11,
                  }}
                />
              )}
              <Area
                type="monotone"
                dataKey="value"
                stroke={meta.color}
                strokeWidth={2}
                fillOpacity={1}
                fill={`url(#${gradientId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
