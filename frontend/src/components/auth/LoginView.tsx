"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import type { UserRole } from "@/components/auth/types";

const DEMO_PERSONAS: readonly {
  role: UserRole;
  title: string;
  email: string;
  password: string;
  zones: string;
  permissions: string;
}[] = [
  {
    role: "admin",
    title: "Admin",
    email: "admin@agripulse.local",
    password: "admin123",
    zones: "All zones (field-north, greenhouse-alpha, utilities)",
    permissions:
      "Full access: users, device overrides, rules, alerts, analytics, and simulator controls.",
  },
  {
    role: "agronomist",
    title: "Agronomist",
    email: "agronomist@agripulse.local",
    password: "agro123",
    zones: "All zones (field-north, greenhouse-alpha, utilities)",
    permissions:
      "View telemetry & analytics, manage IF-THEN rules, export CSV/PDF reports, triage alerts. Read-only on actuators.",
  },
  {
    role: "field_operator",
    title: "Field Operator",
    email: "operator@agripulse.local",
    password: "oper123",
    zones: "Assigned only (field-north, greenhouse-alpha)",
    permissions:
      "View assigned zones, dispatch manual valve/climate commands, acknowledge/resolve zone alerts. No analytics or rule edits.",
  },
];

export function LoginView() {
  const router = useRouter();
  const { user, login, switchDemoRole, logout } = useAuth();
  const [email, setEmail] = useState("admin@agripulse.local");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  async function handlePersonaLogin(role: UserRole) {
    setBusy(true);
    setError(null);
    try {
      await switchDemoRole(role);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo login failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="rounded-xl border border-[#22313f] bg-[#121b24] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-100">
              AgriPulse Sign In &amp; RBAC Personas
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Authenticate with JWT + Argon2 credentials or pick a one-click demo role.
            </p>
          </div>
          {user && (
            <div className="flex items-center gap-3 text-xs">
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-emerald-300">
                Signed in as {user.full_name} ({user.role})
              </span>
              <button
                type="button"
                onClick={logout}
                className="rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-1 text-slate-300 hover:border-slate-500"
              >
                Sign Out
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-xl border border-[#22313f] bg-[#121b24] p-6"
        >
          <h2 className="text-base font-semibold text-slate-100">
            Email &amp; Password
          </h2>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          <label className="block text-xs text-slate-300">
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-2 text-sm text-slate-100"
            />
          </label>

          <label className="block text-xs text-slate-300">
            Password
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#22313f] bg-[#0b1117] px-3 py-2 text-sm text-slate-100"
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            {busy ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <section className="space-y-3 rounded-xl border border-[#22313f] bg-[#121b24] p-6">
          <h2 className="text-base font-semibold text-slate-100">
            One-Click Demo Personas
          </h2>
          <div className="space-y-3">
            {DEMO_PERSONAS.map((persona) => {
              const active = user?.role === persona.role;
              return (
                <article
                  key={persona.role}
                  className={`rounded-lg border p-4 ${
                    active
                      ? "border-emerald-500/40 bg-emerald-500/10"
                      : "border-[#22313f] bg-[#0b1117]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">
                        {persona.title}
                      </h3>
                      <p className="font-mono text-[11px] text-slate-400">
                        {persona.email} / {persona.password}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePersonaLogin(persona.role)}
                      className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {active ? "Active Role" : `Use ${persona.title}`}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-slate-300">
                    {persona.permissions}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Scope: {persona.zones}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
