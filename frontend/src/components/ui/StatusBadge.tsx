import type { ReactNode } from "react";

export type StatusVariant = "online" | "offline" | "fault";

const STATUS_BADGE_STYLES: Record<StatusVariant, string> = {
  online: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  offline: "bg-slate-500/15 text-slate-400 border-slate-500/30",
  fault: "bg-rose-500/15 text-rose-400 border-rose-500/30",
};

const SIZE_STYLES = {
  sm: "px-2.5 py-0.5",
  md: "px-3 py-1",
} as const;

interface StatusBadgeProps {
  status: StatusVariant;
  size?: keyof typeof SIZE_STYLES;
  children: ReactNode;
}

export function StatusBadge({
  status,
  size = "sm",
  children,
}: StatusBadgeProps) {
  const variantClasses =
    STATUS_BADGE_STYLES[status] ?? STATUS_BADGE_STYLES.offline;

  return (
    <span
      className={`inline-flex items-center rounded-full border text-xs font-medium ${SIZE_STYLES[size]} ${variantClasses}`}
    >
      {children}
    </span>
  );
}
