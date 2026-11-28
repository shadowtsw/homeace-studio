import type { DeviceType } from "@/services/batteryService";

/** An icon per device type, as in the battery view and its rules. */
export const DEVICE_TYPE_ICON: Record<DeviceType, string> = {
  motion: "mdi-motion-sensor",
  door: "mdi-door",
  window: "mdi-window-closed-variant",
  water: "mdi-water-alert-outline",
  smoke: "mdi-smoke-detector-variant",
  climateSensor: "mdi-thermometer",
  button: "mdi-gesture-tap-button",
  thermostat: "mdi-thermostat",
  lock: "mdi-lock-outline",
  cover: "mdi-window-shutter",
  valve: "mdi-valve",
  light: "mdi-lightbulb-outline",
  switch: "mdi-toggle-switch-outline",
  other: "mdi-battery-outline",
};
