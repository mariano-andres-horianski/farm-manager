interface ServiceAlertBannerProps {
  error: string;
}

export function ServiceAlertBanner({ error }: ServiceAlertBannerProps) {
  return (
    <aside
      role="alert"
      aria-live="polite"
      className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-300"
    >
      Waiting for backend/simulator services ({error}). Run{" "}
      <code className="font-mono">docker compose up --build</code> to start the
      stack.
    </aside>
  );
}
