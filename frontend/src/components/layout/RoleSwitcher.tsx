"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import type { UserRole } from "@/components/auth/types";

const ROLES: readonly {
  id: UserRole;
  label: string;
  activeClass: string;
}[] = [
  {
    id: "admin",
    label: "Admin",
    activeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  },
  {
    id: "agronomist",
    label: "Agronomist",
    activeClass: "bg-sky-500/20 text-sky-300 border-sky-500/40",
  },
  {
    id: "field_operator",
    label: "Operator",
    activeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  },
];

export function RoleSwitcher() {
  const { user, switchDemoRole } = useAuth();
  const [busyRole, setBusyRole] = useState<UserRole | null>(null);

  async function handleSwitch(role: UserRole) {
    setBusyRole(role);
    try {
      await switchDemoRole(role);
    } finally {
      setBusyRole(null);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <div
        role="group"
        aria-label="Demo role switcher"
        className="inline-flex items-center rounded-lg border border-[#22313f] bg-[#0b1117] p-0.5"
      >
        {ROLES.map((role) => {
          const active = user?.role === role.id;
          return (
            <button
              key={role.id}
              type="button"
              disabled={busyRole !== null}
              onClick={() => void handleSwitch(role.id)}
              title={`Switch demo session to ${role.label}`}
              className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                active
                  ? role.activeClass
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              {role.label}
            </button>
          );
        })}
      </div>

      <Link
        href="/login"
        className="rounded-md border border-[#22313f] bg-[#0b1117] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-slate-500 hover:text-emerald-400"
      >
        {user ? "Account" : "Sign In"}
      </Link>
    </div>
  );
}
