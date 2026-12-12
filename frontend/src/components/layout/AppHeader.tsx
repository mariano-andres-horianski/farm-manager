import { BrandMark } from "@/components/layout/BrandMark";
import { type NavItem, PrimaryNav } from "@/components/layout/PrimaryNav";
import { SimulatorDrawerSlot } from "@/components/layout/SimulatorDrawerSlot";

const NAV_ITEMS: readonly NavItem[] = [
  { label: "Overview", href: "/" },
  { label: "Farm Map", href: "/map" },
  { label: "Telemetry", href: "/#telemetry" },
  { label: "Rules & Alerts", href: "#rules" },
  { label: "Analytics", href: "#analytics" },
];

export function AppHeader() {
  return (
    <header className="border-b border-[#22313f] bg-[#121b24]/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
        <BrandMark />
        <PrimaryNav items={NAV_ITEMS} />
        <SimulatorDrawerSlot />
      </div>
    </header>
  );
}
