import { DeviceMetricList } from "@/components/dashboard/DeviceMetricList";
import { StatusBadge, type StatusVariant } from "@/components/ui/StatusBadge";

export interface SimulatorDevice {
  id: string;
  name: string;
  family: string;
  zone_id: string;
  location?: { lat: number; lng: number };
  status: StatusVariant;
  metrics: Record<string, number>;
  actuators: Record<string, string | number | boolean>;
  updated_at: string;
}

interface DeviceCardProps {
  device: SimulatorDevice;
}

export function DeviceCard({ device }: DeviceCardProps) {
  const headingId = `device-heading-${device.id}`;

  return (
    <article
      aria-labelledby={headingId}
      className="h-full rounded-xl border border-[#22313f] bg-[#121b24] p-5"
    >
      <header className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wider text-slate-400">
            {device.family} · {device.zone_id}
          </p>
          <h3
            id={headingId}
            className="mt-1 text-base font-semibold text-slate-100"
          >
            {device.name}
          </h3>
        </div>
        <StatusBadge size="sm" status={device.status}>
          {device.status}
        </StatusBadge>
      </header>

      <DeviceMetricList metrics={device.metrics} />
    </article>
  );
}
