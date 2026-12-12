"use client";

import type { SimulatorDevice } from "@/components/dashboard/DeviceCard";
import { DeviceMetricList } from "@/components/dashboard/DeviceMetricList";
import { DeviceQuickControls } from "@/components/map/DeviceQuickControls";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface FarmMapInspectorProps {
  devices: SimulatorDevice[];
  selectedDevice: SimulatorDevice | null;
  canControl: boolean;
  onSelectDevice: (deviceId: string) => void;
  onSendCommand: (
    deviceId: string,
    action: string,
    value?: boolean,
  ) => Promise<void>;
  busyDeviceId: string | null;
  commandFeedback: string | null;
}

const STATUS_DOT: Record<SimulatorDevice["status"], string> = {
  online: "bg-emerald-400",
  fault: "bg-rose-400",
  offline: "bg-slate-400",
};

export function FarmMapInspector({
  devices,
  selectedDevice,
  canControl,
  onSelectDevice,
  onSendCommand,
  busyDeviceId,
  commandFeedback,
}: FarmMapInspectorProps) {
  return (
    <aside className="flex flex-col gap-4">
      <section className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
        {selectedDevice ? (
          <>
            <header className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs uppercase tracking-wider text-slate-400">
                  {selectedDevice.family} · {selectedDevice.zone_id}
                </p>
                <h2 className="mt-1 text-base font-semibold text-slate-100">
                  {selectedDevice.name}
                </h2>
                {selectedDevice.location && (
                  <p className="tabular-nums mt-0.5 text-xs text-slate-400">
                    {selectedDevice.location.lat.toFixed(4)},{" "}
                    {selectedDevice.location.lng.toFixed(4)}
                  </p>
                )}
              </div>
              <StatusBadge size="sm" status={selectedDevice.status}>
                {selectedDevice.status}
              </StatusBadge>
            </header>

            <DeviceMetricList metrics={selectedDevice.metrics} />

            <div className="mt-4 border-t border-[#22313f] pt-3">
              <p className="text-xs font-medium text-slate-300">
                Actuator Controls
              </p>
              <DeviceQuickControls
                device={selectedDevice}
                busy={busyDeviceId === selectedDevice.id}
                canControl={canControl}
                onSendCommand={onSendCommand}
              />
              {commandFeedback && (
                <p className="mt-2 text-xs text-emerald-400">
                  {commandFeedback}
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-400">
            Select a device pin on the map or below to inspect telemetry and send commands.
          </p>
        )}
      </section>

      <section className="rounded-xl border border-[#22313f] bg-[#121b24] p-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Fleet Pins ({devices.length})
        </h3>
        <ul className="mt-3 space-y-1.5">
          {devices.map((device) => {
            const active = device.id === selectedDevice?.id;
            return (
              <li key={device.id}>
                <button
                  type="button"
                  onClick={() => onSelectDevice(device.id)}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                    active
                      ? "border-emerald-500/50 bg-emerald-500/10 text-slate-100"
                      : "border-[#22313f] bg-[#0b1117] text-slate-300 hover:border-slate-500"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        STATUS_DOT[device.status] ?? STATUS_DOT.offline
                      }`}
                    />
                    <span className="truncate font-medium">{device.name}</span>
                  </span>
                  <span className="ml-2 shrink-0 text-[11px] text-slate-400">
                    {device.zone_id}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-xl border border-[#22313f] bg-[#121b24] p-4 text-xs text-slate-300">
        <h3 className="font-semibold uppercase tracking-wider text-slate-400">
          Legend
        </h3>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <span>Online</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
            <span>Fault / Leak</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
            <span>Offline</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-0.5 w-4 bg-sky-400" />
            <span>Active Flow</span>
          </div>
        </div>
      </section>
    </aside>
  );
}
