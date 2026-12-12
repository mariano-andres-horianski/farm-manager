import type { Metadata } from "next";
import { RulesAndAlertsView } from "@/components/rules/RulesAndAlertsView";

export const metadata: Metadata = {
  title: "Rules & Alerts — AgriPulse",
  description: "IF-THEN automation rules engine, safety interlocks, and alert center",
};

export default function RulesAndAlertsPage() {
  return <RulesAndAlertsView />;
}
