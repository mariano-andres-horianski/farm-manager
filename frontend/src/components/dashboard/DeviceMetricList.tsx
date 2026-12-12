const METRIC_UNITS: Record<string, string> = {
  moisture_pct: "%",
  level_pct: "%",
  fill_pct: "%",
  humidity_pct: "%",
  volume_l: "L",
  total_liters: "L",
  flow_l_min: "L/min",
  temp_c: "°C",
  co2_ppm: "ppm",
  ec_ms_cm: "mS/cm",
  ph: "pH",
  power_watts: "W",
};

interface DeviceMetricListProps {
  metrics: Record<string, number>;
}

export function DeviceMetricList({ metrics }: DeviceMetricListProps) {
  return (
    <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[#22313f] pt-4 text-sm">
      {Object.entries(metrics).map(([key, value]) => (
        <div key={key}>
          <dt className="text-xs text-slate-400">{key}</dt>
          <dd className="tabular-nums font-semibold text-slate-100">
            {value} {METRIC_UNITS[key] ?? ""}
          </dd>
        </div>
      ))}
    </dl>
  );
}
