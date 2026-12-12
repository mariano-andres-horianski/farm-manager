export interface Coordinates {
  lat: number;
  lng: number;
}

export type ZoneType = "field" | "greenhouse" | "utilities";

export interface FarmZone {
  id: string;
  name: string;
  zone_type: ZoneType;
  description: string;
  polygon: [number, number][];
  center: Coordinates;
}

export type MapLayerMode = "satellite" | "osm" | "blueprint";
