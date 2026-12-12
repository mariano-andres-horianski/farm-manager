export type AnalyticsRange = "1h" | "6h" | "24h" | "7d";

export interface HourlyRollupBucket {
  bucket: string;
  device_id: string;
  family: string;
  zone_id: string;
  reading_count: number;
  avg_moisture_pct: number | null;
  avg_temp_c: number | null;
  avg_level_pct: number | null;
  avg_flow_l_min: number | null;
  water_dispensed_l: number;
  estimated_energy_kwh: number;
}

export interface ZoneComparisonRow {
  zone_id: string;
  device_count: number;
  reading_count: number;
  water_dispensed_l: number;
  estimated_energy_kwh: number;
  avg_moisture_pct: number | null;
  avg_temp_c: number | null;
  open_alert_count: number;
}

export interface AnalyticsOverviewResponse {
  range: AnalyticsRange;
  generated_at: string;
  total_readings: number;
  total_water_dispensed_l: number;
  total_energy_kwh: number;
  active_alerts: number;
  resolved_alerts: number;
  buckets: HourlyRollupBucket[];
  zones: ZoneComparisonRow[];
}
