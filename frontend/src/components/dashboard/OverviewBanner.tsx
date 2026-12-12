import { StatusBadge } from "@/components/ui/StatusBadge";

export interface HealthState {
  status: string;
  service?: string;
}

interface OverviewBannerProps {
  backendHealth: HealthState | null;
  simHealth: HealthState | null;
}

export function OverviewBanner({
  backendHealth,
  simHealth,
}: OverviewBannerProps) {
  return (
    <section
      aria-labelledby="overview-heading"
      className="flex flex-col justify-between gap-4 rounded-xl border border-[#22313f] bg-[#121b24] p-6 sm:flex-row sm:items-center"
    >
      <header>
        <h1
          id="overview-heading"
          className="text-2xl font-semibold text-slate-100"
        >
          Farm Operations Overview
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Live status from FastAPI Core Backend and Physics-Coupled Device
          Simulator.
        </p>
      </header>

      <ul
        aria-label="Service health"
        className="flex flex-wrap gap-3 text-xs font-medium"
      >
        <li className="flex">
          <StatusBadge
            size="md"
            status={backendHealth?.status === "ok" ? "online" : "fault"}
          >
            Backend API: {backendHealth?.status ?? "checking..."}
          </StatusBadge>
        </li>
        <li className="flex">
          <StatusBadge
            size="md"
            status={simHealth?.status === "ok" ? "online" : "fault"}
          >
            Device Simulator: {simHealth?.status ?? "checking..."}
          </StatusBadge>
        </li>
      </ul>
    </section>
  );
}
