import Link from "next/link";

export function BrandMark() {
  return (
    <Link href="/" className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-400"
      />
      <span className="text-lg font-semibold tracking-tight text-slate-100">
        AgriPulse
      </span>
      <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-400">
        IoT Monitor
      </span>
    </Link>
  );
}
