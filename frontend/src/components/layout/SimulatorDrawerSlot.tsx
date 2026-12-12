"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { RoleSwitcher } from "@/components/layout/RoleSwitcher";

export function SimulatorDrawerSlot() {
  const { user } = useAuth();

  return (
    <div className="flex items-center gap-2 text-xs text-slate-400">
      <RoleSwitcher />
      {user?.role === "admin" && (
        <span className="hidden rounded border border-[#22313f] bg-[#0b1117] px-2.5 py-1 lg:inline-block">
          Admin Mode
        </span>
      )}
    </div>
  );
}
