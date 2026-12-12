import type { AnalyticsOverviewResponse } from "@/components/analytics/types";

interface AnalyticsKpiCardsProps {
  overview: AnalyticsOverviewResponse | null;
}

export function AnalyticsKpiCards({ overview }: AnalyticsKpiCardsProps) {
  return (
    <section
      aria-label="Analytics summary KPIs"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
        <p className="text-xs uppercase tracking-wider text-slate-400">
          Water Dispensed
        </p>
        <p className="tabular-nums mt-2 text-2xl font-semibold text-sky-400">
          {overview ? `${overview.total_water_dispensed_l.toFixed(1)} L` : "—"}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Cumulative manifold flow delta
        </p>
      </article>

      <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
        <p className="text-xs uppercase tracking-wider text-slate-400">
          Pump Energy Est.
        </p>
        <p className="tabular-nums mt-2 text-2xl font-semibold text-amber-400">
          {overview ? `${overview.total_energy_kwh.toFixed(4)} kWh` : "—"}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Hourly continuous aggregate rollup
        </p>
      </article>

      <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
        <p className="text-xs uppercase tracking-wider text-slate-400">
          Readings Aggregated
        </p>
        <p className="tabular-nums mt-2 text-2xl font-semibold text-slate-100">
          {overview ? overview.total_readings.toLocaleString() : "—"}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          From TimescaleDB telemetry_hourly
        </p>
      </article>

      <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
        <p className="text-xs uppercase tracking-wider text-slate-400">
          Incident Summary
        </p>
        <p className="tabular-nums mt-2 text-2xl font-semibold text-slate-100">
          {overview
            ? `${overview.active_alerts} / ${overview.resolved_alerts}`
            : "—"}
        </p>
        <p className="mt-1 text-xs text-slate-400">Active vs. resolved alerts</p>
      </article>
    </section>
  );
}
