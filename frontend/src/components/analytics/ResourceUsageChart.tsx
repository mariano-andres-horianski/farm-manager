"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { HourlyRollupBucket } from "@/components/analytics/types";

interface ResourceUsageChartProps {
  buckets: HourlyRollupBucket[];
  loading: boolean;
}

interface HourlyChartRow {
  bucketLabel: string;
  water_dispensed_l: number;
  estimated_energy_kwh: number;
}

export function ResourceUsageChart({
  buckets,
  loading,
}: ResourceUsageChartProps) {
  const data = useMemo<HourlyChartRow[]>(() => {
    const byHour = new Map<
      string,
      { water: number; energy: number; date: Date }
    >();

    for (const item of buckets) {
      const existing = byHour.get(item.bucket);
      if (existing) {
        existing.water += item.water_dispensed_l;
        existing.energy += item.estimated_energy_kwh;
      } else {
        byHour.set(item.bucket, {
          water: item.water_dispensed_l,
          energy: item.estimated_energy_kwh,
          date: new Date(item.bucket),
        });
      }
    }

    return Array.from(byHour.values())
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .map((entry) => ({
        bucketLabel: entry.date.toLocaleTimeString([], {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        water_dispensed_l: Number(entry.water.toFixed(2)),
        estimated_energy_kwh: Number(entry.energy.toFixed(4)),
      }));
  }, [buckets]);

  return (
    <section className="rounded-xl border border-[#22313f] bg-[#121b24] p-6">
      <div className="border-b border-[#22313f] pb-4">
        <h2 className="text-lg font-semibold text-slate-100">
          Hourly Water &amp; Energy Consumption
        </h2>
        <p className="text-xs text-slate-400">
          Materialized via TimescaleDB 1-hour continuous aggregate (telemetry_hourly)
        </p>
      </div>

      <div className="mt-6 h-[320px] w-full">
        {loading && data.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-[#22313f] bg-[#0b1117] text-sm text-slate-400">
            Loading continuous aggregate rollups...
          </div>
        ) : data.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-[#22313f] bg-[#0b1117] text-sm text-slate-400">
            No hourly buckets recorded yet. Wait a few seconds for telemetry ingestion.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
            >
              <CartesianGrid stroke="#22313f" strokeDasharray="3 3" />
              <XAxis
                dataKey="bucketLabel"
                stroke="#8b9bb0"
                fontSize={11}
                tickLine={false}
              />
              <YAxis
                yAxisId="water"
                stroke="#38bdf8"
                fontSize={11}
                tickLine={false}
                width={52}
              />
              <YAxis
                yAxisId="energy"
                orientation="right"
                stroke="#f59e0b"
                fontSize={11}
                tickLine={false}
                width={52}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#121b24",
                  borderColor: "#22313f",
                  borderRadius: "0.5rem",
                  fontSize: "12px",
                  color: "#e6edf3",
                }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Bar
                yAxisId="water"
                dataKey="water_dispensed_l"
                name="Water Dispensed (L)"
                fill="#38bdf8"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                yAxisId="energy"
                dataKey="estimated_energy_kwh"
                name="Est. Energy (kWh)"
                fill="#f59e0b"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
