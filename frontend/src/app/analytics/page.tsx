import type { Metadata } from "next";
import { AnalyticsDashboardView } from "@/components/analytics/AnalyticsDashboardView";

export const metadata: Metadata = {
  title: "Analytics & Reports — AgriPulse",
  description: "TimescaleDB continuous aggregate analytics and CSV/PDF report exports",
};

export default function AnalyticsPage() {
  return <AnalyticsDashboardView />;
}
