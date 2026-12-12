"use client";

import { useCallback, useEffect, useState } from "react";
import { AnalyticsKpiCards } from "@/components/analytics/AnalyticsKpiCards";
import { ResourceUsageChart } from "@/components/analytics/ResourceUsageChart";
import type {
  AnalyticsOverviewResponse,
  AnalyticsRange,
} from "@/components/analytics/types";
import { ZoneComparisonTable } from "@/components/analytics/ZoneComparisonTable";
import { ServiceAlertBanner } from "@/components/ui/ServiceAlertBanner";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8010";

const RANGES: readonly AnalyticsRange[] = ["1h", "6h", "24h", "7d"];

export function AnalyticsDashboardView() {
  const [range, setRange] = useState<AnalyticsRange>("24h");
  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch(
        `${API_URL}/api/v1/analytics/overview?range=${range}`,
      );
      if (!res.ok) throw new Error(`Analytics returned HTTP ${res.status}`);
      const data = (await res.json()) as AnalyticsOverviewResponse;
      setOverview(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load analytics data",
      );
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    setLoading(true);
    void loadOverview();
    const timer = setInterval(() => void loadOverview(), 10000);
    return () => clearInterval(timer);
  }, [loadOverview]);

  const csvUrl = `${API_URL}/api/v1/reports/export.csv?range=${range}`;
  const pdfUrl = `${API_URL}/api/v1/reports/export.pdf?range=${range}`;

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-[#22313f] bg-[#121b24] p-6 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100">
            Analytics &amp; Executive Reports
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            TimescaleDB continuous aggregate rollups with one-click CSV and PDF exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Analytics range"
            className="inline-flex rounded-lg border border-[#22313f] bg-[#0b1117] p-1"
          >
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  range === r
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <a
            href={csvUrl}
            download={`agripulse-report-${range}.csv`}
            className="rounded-lg border border-[#22313f] bg-[#0b1117] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500"
          >
            Export CSV
          </a>
          <a
            href={pdfUrl}
            download={`agripulse-report-${range}.pdf`}
            className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
          >
            Export PDF
          </a>
        </div>
      </section>

      {error && <ServiceAlertBanner error={error} />}

      <AnalyticsKpiCards overview={overview} />

      <ResourceUsageChart
        buckets={overview?.buckets ?? []}
        loading={loading}
      />

      <ZoneComparisonTable zones={overview?.zones ?? []} />
    </div>
  );
}
