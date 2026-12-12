import type { Metadata } from "next";
import { TelemetryDashboardView } from "@/components/telemetry/TelemetryDashboardView";

export const metadata: Metadata = {
  title: "Telemetry — AgriPulse",
  description: "Live WebSocket telemetry streams and TimescaleDB time-series charts",
};

export default function TelemetryPage() {
  return <TelemetryDashboardView />;
}
