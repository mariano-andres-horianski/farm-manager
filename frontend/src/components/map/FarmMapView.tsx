"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { SimulatorDevice } from "@/components/dashboard/DeviceCard";
import { FarmMapInspector } from "@/components/map/FarmMapInspector";
import type { FarmZone, MapLayerMode } from "@/components/map/types";
import { ServiceAlertBanner } from "@/components/ui/ServiceAlertBanner";

const FarmMapCanvas = dynamic(
  () =>
    import("@/components/map/FarmMapCanvas").then((mod) => mod.FarmMapCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center rounded-xl border border-[#22313f] bg-[#0b1117] text-sm text-slate-400">
        Loading interactive farm map...
      </div>
    ),
  },
);

const SIM_URL =
  process.env.NEXT_PUBLIC_SIMULATOR_URL ?? "http://localhost:8011";

const LAYER_OPTIONS: readonly { id: MapLayerMode; label: string }[] = [
  { id: "satellite", label: "Satellite" },
  { id: "osm", label: "OpenStreetMap" },
  { id: "blueprint", label: "Offline Blueprint" },
];

export function FarmMapView() {
  const [zones, setZones] = useState<FarmZone[]>([]);
  const [devices, setDevices] = useState<SimulatorDevice[]>([]);
  const [layerMode, setLayerMode] = useState<MapLayerMode>("satellite");
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(
    "irrig-north-01",
  );
  const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);
  const [commandFeedback, setCommandFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    try {
      const [zonesRes, devicesRes] = await Promise.all([
        fetch(`${SIM_URL}/api/v1/zones`),
        fetch(`${SIM_URL}/api/v1/devices`),
      ]);
      if (!zonesRes.ok || !devicesRes.ok) {
        throw new Error("Simulator returned a non-200 response");
      }
      const [zonesData, devicesData]: [FarmZone[], SimulatorDevice[]] =
        await Promise.all([zonesRes.json(), devicesRes.json()]);

      setZones(zonesData);
      setDevices(devicesData);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to reach device simulator",
      );
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
    const timer = setInterval(() => void loadSnapshot(), 2500);
    return () => clearInterval(timer);
  }, [loadSnapshot]);

  async function handleSendCommand(
    deviceId: string,
    action: string,
    value?: boolean,
  ) {
    setBusyDeviceId(deviceId);
    setCommandFeedback(null);
    try {
      const resp = await fetch(`${SIM_URL}/api/v1/devices/${deviceId}/commands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          value === undefined ? { action } : { action, value },
        ),
      });
      if (!resp.ok) {
        throw new Error(`Command failed with HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as { status: string; message: string };
      setCommandFeedback(`${data.status}: ${data.message}`);
      await loadSnapshot();
    } catch (err) {
      setCommandFeedback(
        err instanceof Error ? err.message : "Failed to dispatch command",
      );
    } finally {
      setBusyDeviceId(null);
    }
  }

  const selectedDevice =
    devices.find((d) => d.id === selectedDeviceId) ?? devices[0] ?? null;

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-[#22313f] bg-[#121b24] p-6 md:flex-row md:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100">
            Interactive Farm Map
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Pergamino demo estate · {zones.length} zones · {devices.length}{" "}
            connected devices
          </p>
        </div>

        <div
          role="group"
          aria-label="Map base layer"
          className="inline-flex rounded-lg border border-[#22313f] bg-[#0b1117] p-1"
        >
          {LAYER_OPTIONS.map((opt) => {
            const active = layerMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLayerMode(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {error && <ServiceAlertBanner error={error} />}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="h-[560px] overflow-hidden rounded-xl border border-[#22313f] bg-[#121b24]">
          <FarmMapCanvas
            zones={zones}
            devices={devices}
            layerMode={layerMode}
            selectedDeviceId={selectedDevice?.id ?? null}
            onSelectDevice={(id) => {
              setSelectedDeviceId(id);
              setCommandFeedback(null);
            }}
            onSendCommand={handleSendCommand}
            busyDeviceId={busyDeviceId}
          />
        </div>

        <FarmMapInspector
          devices={devices}
          selectedDevice={selectedDevice}
          onSelectDevice={(id) => {
            setSelectedDeviceId(id);
            setCommandFeedback(null);
          }}
          onSendCommand={handleSendCommand}
          busyDeviceId={busyDeviceId}
          commandFeedback={commandFeedback}
        />
      </div>
    </div>
  );
}
