import type { StatusVariant } from "@/components/ui/StatusBadge";

export type TimeWindow = "5m" | "15m" | "1h" | "6h" | "24h";

export type WsConnectionState =
  | "connecting"
  | "live"
  | "reconnecting"
  | "offline";

export interface TelemetryReading {
  device_id: string;
  family: string;
  zone_id: string;
  recorded_at: string;
  status: StatusVariant;
  metrics: Record<string, number>;
}

export interface TelemetryPoint {
  recorded_at: string;
  status: StatusVariant;
  metrics: Record<string, number>;
}

export interface TelemetryHistoryResponse {
  device_id: string;
  family: string | null;
  zone_id: string | null;
  window: TimeWindow;
  point_count: number;
  points: TelemetryPoint[];
}

export interface TelemetrySummaryResponse {
  total_devices: number;
  online_devices: number;
  fault_devices: number;
  offline_devices: number;
  total_readings_stored: number;
  active_flow_l_min: number;
  cistern_level_pct: number | null;
  avg_soil_moisture_pct: number | null;
  greenhouse_temp_c: number | null;
  last_ingest_at: string | null;
}

export interface TelemetryWsEnvelope {
  type: string;
  timestamp: string;
  payload: {
    readings?: TelemetryReading[];
  };
}
