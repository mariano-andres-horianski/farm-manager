import type { Metadata } from "next";
import { FarmMapView } from "@/components/map/FarmMapView";

export const metadata: Metadata = {
  title: "Farm Map — AgriPulse",
  description: "Interactive Leaflet farm zone and device map",
};

export default function FarmMapPage() {
  return <FarmMapView />;
}
