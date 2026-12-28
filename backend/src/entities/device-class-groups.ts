/**
 * "Show as": HA offers only the device classes of the same group, so a door contact can become a window
 * but not a smoke detector (the words for its states must fit). After HA's `OVERRIDE_DEVICE_CLASSES`.
 */
export const DEVICE_CLASS_GROUPS: Readonly<Record<string, readonly (readonly string[])[]>> = {
  cover: [
    [
      "awning",
      "blind",
      "curtain",
      "damper",
      "door",
      "garage",
      "gate",
      "shade",
      "shutter",
      "window",
    ],
  ],
  binary_sensor: [
    ["lock"],
    ["window", "door", "garage_door", "opening"],
    ["battery", "battery_charging"],
    ["cold", "gas", "heat"],
    ["running", "motion", "moving", "occupancy", "presence", "vibration"],
    ["power", "plug", "light"],
    ["smoke", "safety", "glass_break", "sound", "problem", "tamper", "carbon_monoxide", "moisture"],
    ["connectivity"],
    ["update"],
  ],
};
