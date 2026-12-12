"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { RoleSwitcher } from "@/components/layout/RoleSwitcher";
import { SimulatorDrawer } from "@/components/simulator/SimulatorDrawer";

export function SimulatorDrawerSlot() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <div className="flex items-center gap-2 text-xs text-slate-400">
      <RoleSwitcher />
      {user?.role === "admin" && (
        <>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Simulator
          </button>
          <SimulatorDrawer open={open} onClose={() => setOpen(false)} />
        </>
      )}
    </div>
  );
}
