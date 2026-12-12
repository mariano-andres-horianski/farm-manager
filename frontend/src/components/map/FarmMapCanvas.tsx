"use client";

import "leaflet/dist/leaflet.css";
import {
  CircleMarker,
  MapContainer,
  Polygon,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
} from "react-leaflet";
import type { SimulatorDevice } from "@/components/dashboard/DeviceCard";
import { DeviceQuickControls } from "@/components/map/DeviceQuickControls";
import type { FarmZone, MapLayerMode, ZoneType } from "@/components/map/types";

interface FarmMapCanvasProps {
  zones: FarmZone[];
  devices: SimulatorDevice[];
  layerMode: MapLayerMode;
  selectedDeviceId: string | null;
  canControl: boolean;
  onSelectDevice: (deviceId: string) => void;
  onSendCommand: (
    deviceId: string,
    action: string,
    value?: boolean,
  ) => Promise<void>;
  busyDeviceId: string | null;
}

const FARM_CENTER: [number, number] = [-33.89, -60.5705];

const ZONE_COLORS: Record<ZoneType, { color: string; fillColor: string }> = {
  field: { color: "#10b981", fillColor: "#10b981" },
  greenhouse: { color: "#38bdf8", fillColor: "#38bdf8" },
  utilities: { color: "#f59e0b", fillColor: "#f59e0b" },
};

const DEVICE_STATUS_COLORS: Record<SimulatorDevice["status"], string> = {
  online: "#10b981",
  fault: "#f43f5e",
  offline: "#64748b",
};

export function FarmMapCanvas({
  zones,
  devices,
  layerMode,
  selectedDeviceId,
  canControl,
  onSelectDevice,
  onSendCommand,
  busyDeviceId,
}: FarmMapCanvasProps) {
  const cistern = devices.find((d) => d.id === "cistern-01");
  const irrig = devices.find((d) => d.id === "irrig-north-01");
  const irrigFlow = irrig?.metrics.flow_l_min ?? 0;

  const pipeStyle =
    irrigFlow >= 80
      ? { color: "#f43f5e", weight: 5, dashArray: "8 4", opacity: 0.95 }
      : irrigFlow > 0
        ? { color: "#38bdf8", weight: 4, opacity: 0.9 }
        : { color: "#64748b", weight: 2.5, dashArray: "6 6", opacity: 0.7 };

  return (
    <MapContainer
      center={FARM_CENTER}
      zoom={16}
      scrollWheelZoom
      className={`h-full w-full rounded-xl ${
        layerMode === "blueprint" ? "agripulse-blueprint-grid" : ""
      }`}
    >
      {layerMode === "satellite" && (
        <TileLayer
          attribution="Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        />
      )}

      {layerMode === "osm" && (
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
      )}

      {zones.map((zone) => {
        const style = ZONE_COLORS[zone.zone_type] ?? ZONE_COLORS.field;
        return (
          <Polygon
            key={zone.id}
            positions={zone.polygon}
            pathOptions={{
              color: style.color,
              fillColor: style.fillColor,
              fillOpacity: layerMode === "blueprint" ? 0.18 : 0.24,
              weight: 2,
            }}
          >
            <Tooltip sticky>
              <div className="text-xs">
                <p className="font-semibold text-slate-100">{zone.name}</p>
                <p className="text-slate-300">{zone.description}</p>
              </div>
            </Tooltip>
          </Polygon>
        );
      })}

      {cistern?.location && irrig?.location && (
        <Polyline
          positions={[
            [cistern.location.lat, cistern.location.lng],
            [irrig.location.lat, irrig.location.lng],
          ]}
          pathOptions={pipeStyle}
        >
          <Tooltip sticky>
            <span className="text-xs tabular-nums">
              Main Irrigation Line ·{" "}
              {irrigFlow >= 80
                ? `LEAK DETECTED (${irrigFlow} L/min)`
                : irrigFlow > 0
                  ? `Active (${irrigFlow} L/min)`
                  : "Standby (0 L/min)"}
            </span>
          </Tooltip>
        </Polyline>
      )}

      {devices.map((device) => {
        if (!device.location) return null;
        const isSelected = device.id === selectedDeviceId;
        const fillColor =
          DEVICE_STATUS_COLORS[device.status] ?? DEVICE_STATUS_COLORS.offline;

        return (
          <CircleMarker
            key={device.id}
            center={[device.location.lat, device.location.lng]}
            radius={isSelected ? 13 : 10}
            pathOptions={{
              color: isSelected ? "#f8fafc" : "#0b1117",
              weight: isSelected ? 3 : 2,
              fillColor,
              fillOpacity: 0.95,
            }}
            eventHandlers={{
              click: () => onSelectDevice(device.id),
            }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              <span className="text-xs font-medium">
                {device.name} ({device.status})
              </span>
            </Tooltip>
            <Popup>
              <div className="min-w-52 space-y-2 text-xs">
                <div>
                  <p className="uppercase tracking-wider text-slate-400">
                    {device.family} · {device.zone_id}
                  </p>
                  <p className="text-sm font-semibold text-slate-100">
                    {device.name}
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-[#22313f] pt-2">
                  {Object.entries(device.metrics).map(([metric, val]) => (
                    <div key={metric}>
                      <dt className="text-[11px] text-slate-400">{metric}</dt>
                      <dd className="tabular-nums font-semibold text-slate-100">
                        {val}
                      </dd>
                    </div>
                  ))}
                </dl>

                <DeviceQuickControls
                  device={device}
                  busy={busyDeviceId === device.id}
                  canControl={canControl}
                  onSendCommand={onSendCommand}
                />
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
