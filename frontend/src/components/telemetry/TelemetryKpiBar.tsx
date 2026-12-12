import type {
  TelemetrySummaryResponse,
  WsConnectionState,
} from "@/components/telemetry/types";

interface TelemetryKpiBarProps {
  summary: TelemetrySummaryResponse | null;
  connectionState: WsConnectionState;
}

const WS_BADGE_STYLES: Record<WsConnectionState, string> = {
  live: "border-emerald-500/30 bg-emerald-500/15 text-emerald-400",
  connecting: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  reconnecting: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  offline: "border-rose-500/30 bg-rose-500/15 text-rose-400",
};

export function TelemetryKpiBar({
  summary,
  connectionState,
}: TelemetryKpiBarProps) {
  const cisternPct = summary?.cistern_level_pct ?? null;
  const cisternTone =
    cisternPct === null
      ? "text-slate-100"
      : cisternPct < 15
        ? "text-rose-400"
        : cisternPct < 30
          ? "text-amber-400"
          : "text-emerald-400";

  return (
    <section
      aria-label="Fleet telemetry KPIs"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
        <p className="text-xs uppercase tracking-wider text-slate-400">
          Fleet Online
        </p>
        <p className="tabular-nums mt-2 text-2xl font-semibold text-slate-100">
          {summary
            ? `${summary.online_devices} / ${summary.total_devices}`
            : "—"}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          {summary
            ? `${summary.fault_devices} fault · ${summary.offline_devices} offline`
            : "Waiting for telemetry"}
        </p>
      </article>

      <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
        <p className="text-xs uppercase tracking-wider text-slate-400">
          Cistern Reserve
        </p>
        <p className={`tabular-nums mt-2 text-2xl font-semibold ${cisternTone}`}>
          {cisternPct !== null ? `${cisternPct.toFixed(1)} %` : "—"}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Safety dry-run interlock at 15.0%
        </p>
      </article>

      <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
        <p className="text-xs uppercase tracking-wider text-slate-400">
          Field Moisture &amp; Flow
        </p>
        <p className="tabular-nums mt-2 text-2xl font-semibold text-slate-100">
          {summary?.avg_soil_moisture_pct !== null &&
          summary?.avg_soil_moisture_pct !== undefined
            ? `${summary.avg_soil_moisture_pct.toFixed(1)} %`
            : "—"}
        </p>
        <p className="tabular-nums mt-1 text-xs text-slate-400">
          Active flow: {summary ? `${summary.active_flow_l_min} L/min` : "—"}
        </p>
      </article>

      <article className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs uppercase tracking-wider text-slate-400">
            TimescaleDB Rows
          </p>
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${WS_BADGE_STYLES[connectionState]}`}
          >
            WS: {connectionState}
          </span>
        </div>
        <p className="tabular-nums mt-2 text-2xl font-semibold text-slate-100">
          {summary ? summary.total_readings_stored.toLocaleString() : "—"}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Greenhouse:{" "}
          <span className="tabular-nums">
            {summary?.greenhouse_temp_c !== null &&
            summary?.greenhouse_temp_c !== undefined
              ? `${summary.greenhouse_temp_c.toFixed(1)} °C`
              : "—"}
          </span>
        </p>
      </article>
    </section>
  );
}
