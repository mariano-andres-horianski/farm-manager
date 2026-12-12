"use client";

import { useCallback, useEffect, useState } from "react";
import { AnalyticsKpiCards } from "@/components/analytics/AnalyticsKpiCards";
import { ResourceUsageChart } from "@/components/analytics/ResourceUsageChart";
import type {
  AnalyticsOverviewResponse,
  AnalyticsRange,
} from "@/components/analytics/types";
import { ZoneComparisonTable } from "@/components/analytics/ZoneComparisonTable";
import { useAuth } from "@/components/auth/AuthProvider";
import { ServiceAlertBanner } from "@/components/ui/ServiceAlertBanner";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8010";

const RANGES: readonly AnalyticsRange[] = ["1h", "6h", "24h", "7d"];

export function AnalyticsDashboardView() {
  const { token, user, switchDemoRole } = useAuth();
  const [range, setRange] = useState<AnalyticsRange>("24h");
  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<"csv" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canViewAnalytics =
    user?.role === "admin" || user?.role === "agronomist";

  const loadOverview = useCallback(async () => {
    if (!token || !canViewAnalytics) return;
    try {
      const res = await fetch(
        `${API_URL}/api/v1/analytics/overview?range=${range}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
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
  }, [canViewAnalytics, range, token]);

  useEffect(() => {
    if (!canViewAnalytics) return;
    setLoading(true);
    void loadOverview();
    const timer = setInterval(() => void loadOverview(), 10000);
    return () => clearInterval(timer);
  }, [canViewAnalytics, loadOverview]);

  async function handleDownload(kind: "csv" | "pdf") {
    if (!token) return;
    setDownloading(kind);
    try {
      const res = await fetch(
        `${API_URL}/api/v1/reports/export.${kind}?range=${range}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) {
        throw new Error(`Export ${kind.toUpperCase()} failed (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `agripulse-report-${range}.${kind}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to export report",
      );
    } finally {
      setDownloading(null);
    }
  }

  if (user && !canViewAnalytics) {
    return (
      <section className="mx-auto max-w-2xl rounded-xl border border-amber-500/30 bg-[#121b24] p-8 text-center">
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
          RBAC Restricted Area
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-100">
          Analytics &amp; Reports Require Admin or Agronomist Role
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          You are currently signed in as <span className="text-slate-200">{user.full_name}</span>{" "}
          (<span className="font-mono">{user.role}</span>). Field Operators can monitor assigned zones,
          control local actuators, and triage alerts, while executive rollups and exports are restricted.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => void switchDemoRole("agronomist")}
            className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-500"
          >
            Switch to Agronomist
          </button>
          <button
            type="button"
            onClick={() => void switchDemoRole("admin")}
            className="rounded-lg border border-[#22313f] bg-[#0b1117] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500"
          >
            Switch to Admin
          </button>
        </div>
      </section>
    );
  }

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

          <button
            type="button"
            disabled={!token || downloading !== null}
            onClick={() => void handleDownload("csv")}
            className="rounded-lg border border-[#22313f] bg-[#0b1117] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500 disabled:opacity-50"
          >
            {downloading === "csv" ? "Exporting..." : "Export CSV"}
          </button>
          <button
            type="button"
            disabled={!token || downloading !== null}
            onClick={() => void handleDownload("pdf")}
            className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            {downloading === "pdf" ? "Exporting..." : "Export PDF"}
          </button>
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
