"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import type {
  TelemetryReading,
  TelemetryWsEnvelope,
  WsConnectionState,
} from "@/components/telemetry/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8010";
const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8010/ws/telemetry";

export interface TelemetryStreamState {
  latestByDevice: Record<string, TelemetryReading>;
  lastBatch: TelemetryReading[];
  connectionState: WsConnectionState;
  lastUpdateAt: string | null;
}

export function useTelemetryStream(): TelemetryStreamState {
  const { token, user } = useAuth();
  const [latestByDevice, setLatestByDevice] = useState<
    Record<string, TelemetryReading>
  >({});
  const [lastBatch, setLastBatch] = useState<TelemetryReading[]>([]);
  const [connectionState, setConnectionState] =
    useState<WsConnectionState>("connecting");
  const [lastUpdateAt, setLastUpdateAt] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !user) {
      setLatestByDevice({});
      return;
    }

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    const isOperator = user.role === "field_operator";
    const allowedZones = new Set(user.assigned_zones);

    async function fetchInitialLatest() {
      try {
        const res = await fetch(`${API_URL}/api/v1/telemetry/latest`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || disposed) return;
        const data = (await res.json()) as Record<string, TelemetryReading>;
        setLatestByDevice(data);
      } catch {
        // WebSocket reconnect will populate once backend is reachable
      }
    }

    function connect(isRetry: boolean) {
      if (disposed) return;
      setConnectionState(isRetry ? "reconnecting" : "connecting");

      try {
        socket = new WebSocket(WS_URL);
      } catch {
        setConnectionState("offline");
        reconnectTimer = setTimeout(() => connect(true), 3000);
        return;
      }

      socket.onopen = () => {
        if (disposed) return;
        setConnectionState("live");
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const envelope = JSON.parse(event.data) as TelemetryWsEnvelope;
          if (
            envelope.type !== "telemetry.update" ||
            !Array.isArray(envelope.payload?.readings)
          ) {
            return;
          }
          const readings = isOperator
            ? envelope.payload.readings.filter((r) => allowedZones.has(r.zone_id))
            : envelope.payload.readings;
          if (readings.length === 0) return;

          setLastBatch(readings);
          setLastUpdateAt(envelope.timestamp);
          setLatestByDevice((prev) => {
            const next = { ...prev };
            for (const reading of readings) {
              next[reading.device_id] = reading;
            }
            return next;
          });
        } catch {
          // Ignore malformed envelopes
        }
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onclose = () => {
        if (disposed) return;
        setConnectionState("reconnecting");
        reconnectTimer = setTimeout(() => connect(true), 2500);
      };
    }

    void fetchInitialLatest();
    connect(false);

    return () => {
      disposed = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [token, user]);

  return { latestByDevice, lastBatch, connectionState, lastUpdateAt };
}
