"use client";

import type { TelemetryReading } from "@/components/telemetry/types";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMetricValue } from "@/lib/metrics";

interface TelemetryDeviceTableProps {
  readings: TelemetryReading[];
  selectedDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
}

export function TelemetryDeviceTable({
  readings,
  selectedDeviceId,
  onSelectDevice,
}: TelemetryDeviceTableProps) {
  return (
    <section className="overflow-hidden rounded-xl border border-[#22313f] bg-[#121b24]">
      <header className="border-b border-[#22313f] px-6 py-4">
        <h2 className="text-base font-semibold text-slate-100">
          Live Device Shadows ({readings.length})
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">
          Click any device row to inspect its TimescaleDB time-series chart above.
        </p>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#22313f] bg-[#0b1117] text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-6 py-3">Device</th>
              <th className="px-4 py-3">Zone</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Latest SI Metrics</th>
              <th className="px-6 py-3 text-right">Last Reading</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#22313f]">
            {readings.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-6 py-8 text-center text-sm text-slate-400"
                >
                  Waiting for telemetry ingest batches from the simulator...
                </td>
              </tr>
            ) : (
              readings.map((reading) => {
                const selected = reading.device_id === selectedDeviceId;
                const timeStr = new Date(
                  reading.recorded_at,
                ).toLocaleTimeString();

                return (
                  <tr
                    key={reading.device_id}
                    onClick={() => onSelectDevice(reading.device_id)}
                    className={`cursor-pointer transition-colors ${
                      selected
                        ? "bg-emerald-500/10"
                        : "hover:bg-[#16222d]"
                    }`}
                  >
                    <td className="px-6 py-3.5">
                      <p className="font-medium text-slate-100">
                        {reading.device_id}
                      </p>
                      <p className="text-xs uppercase text-slate-400">
                        {reading.family}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-300">
                      {reading.zone_id}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge size="sm" status={reading.status}>
                        {reading.status}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(reading.metrics).map(([key, value]) => (
                          <span
                            key={key}
                            className="tabular-nums rounded border border-[#22313f] bg-[#0b1117] px-2 py-0.5 text-xs text-slate-200"
                          >
                            <span className="text-slate-400">{key}: </span>
                            {formatMetricValue(key, value)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="tabular-nums px-6 py-3.5 text-right text-xs text-slate-400">
                      {timeStr}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
