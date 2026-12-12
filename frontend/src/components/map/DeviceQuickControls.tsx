"use client";

import type { SimulatorDevice } from "@/components/dashboard/DeviceCard";

interface DeviceQuickControlsProps {
  device: SimulatorDevice;
  busy: boolean;
  canControl?: boolean;
  onSendCommand: (
    deviceId: string,
    action: string,
    value?: boolean,
  ) => Promise<void>;
}

export function DeviceQuickControls({
  device,
  busy,
  canControl = true,
  onSendCommand,
}: DeviceQuickControlsProps) {
  const isOffline = device.status === "offline";

  if (!canControl && (device.family === "irrigation" || device.family === "greenhouse")) {
    return (
      <p className="mt-3 text-xs text-amber-300/90">
        Actuator controls are read-only for Agronomist. Switch to Admin or Operator to dispatch commands.
      </p>
    );
  }

  if (device.family === "irrigation") {
    const isOpen = device.actuators.valve_state === "OPEN";
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || isOffline || isOpen}
          onClick={() => void onSendCommand(device.id, "open_valve")}
          className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Open Valve
        </button>
        <button
          type="button"
          disabled={busy || isOffline || !isOpen}
          onClick={() => void onSendCommand(device.id, "close_valve")}
          className="rounded-md border border-[#22313f] bg-[#0b1117] px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Close Valve
        </button>
      </div>
    );
  }

  if (device.family === "greenhouse") {
    const heaterOn = Boolean(device.actuators.heater_on);
    const ventOpen = Boolean(device.actuators.vent_open);
    const co2On = Boolean(device.actuators.co2_injector_on);

    const toggles = [
      { label: "Heater", action: "set_heater", active: heaterOn },
      { label: "Vent", action: "set_vent", active: ventOpen },
      { label: "CO₂", action: "set_co2_injector", active: co2On },
    ];

    return (
      <div className="mt-3 flex flex-wrap gap-2">
        {toggles.map((toggle) => (
          <button
            key={toggle.action}
            type="button"
            disabled={busy || isOffline}
            onClick={() =>
              void onSendCommand(device.id, toggle.action, !toggle.active)
            }
            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${
              toggle.active
                ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                : "border-[#22313f] bg-[#0b1117] text-slate-300 hover:border-slate-500"
            }`}
          >
            {toggle.label}: {toggle.active ? "ON" : "OFF"}
          </button>
        ))}
      </div>
    );
  }

  return (
    <p className="mt-3 text-xs text-slate-400">
      Read-only sensor telemetry node.
    </p>
  );
}
