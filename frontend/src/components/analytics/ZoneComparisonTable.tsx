import type { ZoneComparisonRow } from "@/components/analytics/types";

interface ZoneComparisonTableProps {
  zones: ZoneComparisonRow[];
}

export function ZoneComparisonTable({ zones }: ZoneComparisonTableProps) {
  return (
    <section className="overflow-hidden rounded-xl border border-[#22313f] bg-[#121b24]">
      <header className="border-b border-[#22313f] px-6 py-4">
        <h2 className="text-base font-semibold text-slate-100">
          Zone Performance Comparison ({zones.length})
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">
          Aggregated water usage, pump power, environmental averages, and open alerts per zone
        </p>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#22313f] bg-[#0b1117] text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-6 py-3">Zone</th>
              <th className="px-4 py-3 text-right">Devices</th>
              <th className="px-4 py-3 text-right">Readings</th>
              <th className="px-4 py-3 text-right">Water (L)</th>
              <th className="px-4 py-3 text-right">Energy (kWh)</th>
              <th className="px-4 py-3 text-right">Avg Moisture</th>
              <th className="px-4 py-3 text-right">Avg Temp</th>
              <th className="px-6 py-3 text-right">Open Alerts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#22313f]">
            {zones.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-6 py-8 text-center text-sm text-slate-400"
                >
                  No zone rollup data available yet.
                </td>
              </tr>
            ) : (
              zones.map((zone) => (
                <tr key={zone.zone_id} className="hover:bg-[#16222d]">
                  <td className="px-6 py-3.5 font-medium text-slate-100">
                    {zone.zone_id}
                  </td>
                  <td className="tabular-nums px-4 py-3.5 text-right text-slate-300">
                    {zone.device_count}
                  </td>
                  <td className="tabular-nums px-4 py-3.5 text-right text-slate-300">
                    {zone.reading_count.toLocaleString()}
                  </td>
                  <td className="tabular-nums px-4 py-3.5 text-right text-sky-300">
                    {zone.water_dispensed_l.toFixed(1)} L
                  </td>
                  <td className="tabular-nums px-4 py-3.5 text-right text-amber-300">
                    {zone.estimated_energy_kwh.toFixed(4)} kWh
                  </td>
                  <td className="tabular-nums px-4 py-3.5 text-right text-slate-200">
                    {zone.avg_moisture_pct !== null
                      ? `${zone.avg_moisture_pct.toFixed(1)} %`
                      : "—"}
                  </td>
                  <td className="tabular-nums px-4 py-3.5 text-right text-slate-200">
                    {zone.avg_temp_c !== null
                      ? `${zone.avg_temp_c.toFixed(1)} °C`
                      : "—"}
                  </td>
                  <td className="tabular-nums px-6 py-3.5 text-right">
                    <span
                      className={
                        zone.open_alert_count > 0
                          ? "font-semibold text-rose-400"
                          : "text-emerald-400"
                      }
                    >
                      {zone.open_alert_count}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
