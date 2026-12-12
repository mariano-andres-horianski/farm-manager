import { getMetricUnit } from "@/lib/metrics";

interface DeviceMetricListProps {
  metrics: Record<string, number>;
}

export function DeviceMetricList({ metrics }: DeviceMetricListProps) {
  return (
    <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[#22313f] pt-4 text-sm">
      {Object.entries(metrics).map(([key, value]) => {
        const unit = getMetricUnit(key);
        return (
          <div key={key}>
            <dt className="text-xs text-slate-400">{key}</dt>
            <dd className="tabular-nums font-semibold text-slate-100">
              {value} {unit}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
