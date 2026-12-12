"use client";

import type {
  AutomationRule,
  RuleEvaluationResult,
} from "@/components/rules/types";

interface RuleListPanelProps {
  rules: AutomationRule[];
  canManageRules: boolean;
  busyRuleId: string | null;
  evalResults: Record<string, RuleEvaluationResult>;
  onToggleEnabled: (rule: AutomationRule) => Promise<void>;
  onEvaluateNow: (ruleId: string) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
}

export function RuleListPanel({
  rules,
  canManageRules,
  busyRuleId,
  evalResults,
  onToggleEnabled,
  onEvaluateNow,
  onDeleteRule,
}: RuleListPanelProps) {
  return (
    <section className="rounded-xl border border-[#22313f] bg-[#121b24] p-6">
      <div className="border-b border-[#22313f] pb-4">
        <h2 className="text-lg font-semibold text-slate-100">
          Automation Rules ({rules.length})
        </h2>
        <p className="text-xs text-slate-400">
          IF-THEN closed-loop policies with cooldowns and hardware safety interlocks
        </p>
      </div>

      <div className="mt-4 space-y-3">
        {rules.map((rule) => {
          const isBusy = busyRuleId === rule.id;
          const lastEval = evalResults[rule.id];

          return (
            <article
              key={rule.id}
              className="rounded-lg border border-[#22313f] bg-[#0b1117] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">
                      {rule.name}
                    </h3>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        rule.enabled
                          ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                          : "border-slate-500/30 bg-slate-500/15 text-slate-400"
                      }`}
                    >
                      {rule.enabled ? "Active" : "Paused"}
                    </span>
                  </div>
                  {rule.description && (
                    <p className="mt-1 text-xs text-slate-400">
                      {rule.description}
                    </p>
                  )}
                </div>

                <span className="tabular-nums rounded border border-[#22313f] bg-[#121b24] px-2 py-0.5 text-[11px] text-slate-300">
                  Cooldown: {rule.cooldown_seconds}s
                </span>
              </div>

              <div className="mt-3 space-y-1.5 rounded-md border border-[#22313f] bg-[#121b24] p-3 text-xs">
                <p className="font-mono text-slate-200">
                  <span className="text-sky-400">IF</span> {rule.source_device_id}.
                  {rule.metric} {rule.operator}{" "}
                  <span className="tabular-nums font-semibold">
                    {rule.threshold}
                  </span>
                </p>
                {rule.interlocks.map((il, idx) => (
                  <p key={`${il.device_id}-${idx}`} className="font-mono text-amber-300">
                    <span className="text-amber-400">GUARD</span> {il.device_id}.
                    {il.metric} {il.operator}{" "}
                    <span className="tabular-nums">{il.threshold}</span>
                  </p>
                ))}
                <p className="font-mono text-emerald-300">
                  <span className="text-emerald-400">THEN</span>{" "}
                  {rule.action && rule.target_device_id
                    ? `${rule.action}${
                        rule.action_value !== null &&
                        rule.action_value !== undefined
                          ? `(${String(rule.action_value)})`
                          : ""
                      } → ${rule.target_device_id}`
                    : `Raise ${rule.severity} alert`}
                </p>
              </div>

              {lastEval && (
                <p className="mt-2 text-xs text-slate-300">
                  Last eval: {lastEval.message}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#22313f] pt-3 text-xs">
                <span className="tabular-nums text-[11px] text-slate-400">
                  {rule.last_triggered_at
                    ? `Triggered ${new Date(rule.last_triggered_at).toLocaleTimeString()}`
                    : "Never triggered"}
                </span>

                {canManageRules ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onEvaluateNow(rule.id)}
                      className="rounded-md border border-[#22313f] bg-[#121b24] px-2.5 py-1 font-medium text-slate-200 transition hover:border-slate-500 disabled:opacity-50"
                    >
                      Evaluate Now
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onToggleEnabled(rule)}
                      className="rounded-md border border-[#22313f] bg-[#121b24] px-2.5 py-1 font-medium text-slate-200 transition hover:border-slate-500 disabled:opacity-50"
                    >
                      {rule.enabled ? "Pause" : "Enable"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onDeleteRule(rule.id)}
                      className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Read-only for Field Operator
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
