import {
  DeviceCard,
  type SimulatorDevice,
} from "@/components/dashboard/DeviceCard";

interface DeviceTelemetryGridProps {
  devices: readonly SimulatorDevice[];
}

export function DeviceTelemetryGrid({ devices }: DeviceTelemetryGridProps) {
  return (
    <section id="telemetry" aria-labelledby="telemetry-heading">
      <h2 id="telemetry-heading" className="sr-only">
        Device Telemetry
      </h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {devices.map((device) => (
          <li key={device.id}>
            <DeviceCard device={device} />
          </li>
        ))}
      </ul>
    </section>
  );
}
