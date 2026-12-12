export type FaultType =
  | "pipe_leak"
  | "sensor_offline"
  | "heatwave"
  | "pump_failure"
  | "cistern_refill";

export interface ClockState {
  paused: boolean;
  time_scale: number;
  sim_time: string;
  active_faults: string[];
}
