export interface MetricMeta {
  label: string;
  unit: string;
  color: string;
  referenceThreshold?: number;
  referenceLabel?: string;
}

export const METRIC_META: Record<string, MetricMeta> = {
  moisture_pct: {
    label: "Soil Moisture",
    unit: "%",
    color: "#10b981",
    referenceThreshold: 28,
    referenceLabel: "Auto-Irrigate (28%)",
  },
  level_pct: {
    label: "Cistern Level",
    unit: "%",
    color: "#38bdf8",
    referenceThreshold: 15,
    referenceLabel: "Dry-Run Interlock (15%)",
  },
  fill_pct: {
    label: "Silo Fill",
    unit: "%",
    color: "#f59e0b",
  },
  humidity_pct: {
    label: "Humidity",
    unit: "%",
    color: "#38bdf8",
  },
  volume_l: {
    label: "Volume",
    unit: "L",
    color: "#0ea5e9",
  },
  total_liters: {
    label: "Total Dispensed",
    unit: "L",
    color: "#34d399",
  },
  flow_l_min: {
    label: "Flow Rate",
    unit: "L/min",
    color: "#38bdf8",
    referenceThreshold: 80,
    referenceLabel: "Leak Threshold (80 L/min)",
  },
  temp_c: {
    label: "Temperature",
    unit: "°C",
    color: "#f59e0b",
  },
  co2_ppm: {
    label: "CO₂ Concentration",
    unit: "ppm",
    color: "#a78bfa",
  },
  ec_ms_cm: {
    label: "Soil EC",
    unit: "mS/cm",
    color: "#2dd4bf",
  },
  ph: {
    label: "Soil pH",
    unit: "pH",
    color: "#fbbf24",
  },
  power_watts: {
    label: "Pump Power",
    unit: "W",
    color: "#fb7185",
  },
};

export function getMetricMeta(key: string): MetricMeta {
  return (
    METRIC_META[key] ?? {
      label: key,
      unit: "",
      color: "#10b981",
    }
  );
}

export function getMetricUnit(key: string): string {
  return METRIC_META[key]?.unit ?? "";
}

export function formatMetricValue(key: string, value: number): string {
  const unit = getMetricUnit(key);
  const formatted = Number.isInteger(value) ? value.toString() : value.toFixed(2).replace(/\.?0+$/, "");
  return unit ? `${formatted} ${unit}` : formatted;
}
