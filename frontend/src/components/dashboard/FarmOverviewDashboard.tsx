"use client";

import { useEffect, useState } from "react";
import type { SimulatorDevice } from "@/components/dashboard/DeviceCard";
import { DeviceTelemetryGrid } from "@/components/dashboard/DeviceTelemetryGrid";
import {
  type HealthState,
  OverviewBanner,
} from "@/components/dashboard/OverviewBanner";
import { ServiceAlertBanner } from "@/components/ui/ServiceAlertBanner";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8010";
const SIM_URL =
  process.env.NEXT_PUBLIC_SIMULATOR_URL ?? "http://localhost:8011";

export function FarmOverviewDashboard() {
  const [backendHealth, setBackendHealth] = useState<HealthState | null>(null);
  const [simHealth, setSimHealth] = useState<HealthState | null>(null);
  const [devices, setDevices] = useState<SimulatorDevice[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [beRes, simRes, devRes] = await Promise.all([
          fetch(`${API_URL}/health`),
          fetch(`${SIM_URL}/health`),
          fetch(`${SIM_URL}/api/v1/devices`),
        ]);

        if (!active) return;

        setBackendHealth(beRes.ok ? await beRes.json() : { status: "error" });
        setSimHealth(simRes.ok ? await simRes.json() : { status: "error" });
        setDevices(devRes.ok ? await devRes.json() : []);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to reach local services",
        );
      }
    }

    load();
    const timer = setInterval(load, 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="space-y-8">
      <OverviewBanner backendHealth={backendHealth} simHealth={simHealth} />
      {error && <ServiceAlertBanner error={error} />}
      <DeviceTelemetryGrid devices={devices} />
    </div>
  );
}
