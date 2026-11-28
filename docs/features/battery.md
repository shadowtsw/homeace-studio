# Batteries

Which devices need new batteries soon, which stopped reporting, and which automations depend on them.
Without setup: HomeAce Studio finds every device with a battery sensor in HA. The endpoints are in
[../api.md](../api.md#batteries-apibattery). The view comes with the check-up card "Batterien"
([checkup.md](checkup.md)).

## Model

`analyzeBatteries` (`backend/src/battery/battery-analysis.ts`, pure, tested) turns HA's data into one
`BatteryDevice` per device:

- **Found by** an enabled entity with `device_class: battery` on a device that is no service: a
  percentage sensor first, a "battery low" binary sensor only when there is none (`reportsLow`, no bar).
- **Last report:** the newest `last_reported` (else `last_updated`, `last_changed`) of **any** entity of
  the device, not only the battery: battery sensors often report every few hours, a motion sensor that
  still reports motion is alive. `unavailable` / `unknown` count as no report.
- **Silent** when the last report is older than the first matching rule's hours, else `restHours`
  ("Alle anderen", 3 days). Rules look at a label (id), a device type or an area (id), so renaming them
  in HA keeps the rule. Durations: 12 h … 14 days (`SILENT_HOURS`).
- **Weak** below `lowPercent` (30 %) or when the binary sensor says low. The counts call a silent device
  silent, not weak (its value is probably old).
- **Device type** from what HA knows: an actor domain first (climate → thermostat, lock, cover, valve,
  light, switch), else the device classes of its sensors (water, smoke, window, door, motion,
  temperature/humidity), event entities → button, else `other`. **Kind**: actor when it has something
  to switch (`ACTOR_DOMAINS`), else sensor.
- **Folder** of its entities (HomeAce Studio's own category scope), a regular entity before the
  diagnostic battery. **Used by**: automations, scripts and scenes from the dependency index that name
  one of its entities.
- **Battery type:** the one the user entered wins; else the sensor of the HACS integration
  "Battery Notes" (`platform: battery_notes`, entity ID ending in `_battery_type`), when installed.

## Settings

Once for the whole home (owner 28.11.), in `overlay.battery`: `lowPercent`, `restHours`, `rules`, `types`
(by device id). `normalizeBatterySettings` checks them on every read and write: unknown fields and rule
kinds are dropped, numbers out of range fall back, at most 20 rules, rule values and battery types are
plain text (`cleanText` from `core/`, at most 64 / 40 characters), device ids must look like ids. The
DTOs refuse wrong input before that (400). Not offered through the AI access (MCP).

## Demo

The sorting part of the demo home has battery devices at different levels; "Guest room motion sensor"
stopped reporting 4 days ago, "Kids room thermostat" 15 hours ago (silent with a thermostat rule of 12 h).

## To check on a real HA

`last_reported` arrives for Zigbee devices (ZHA, Zigbee2MQTT) when the value does not change; a Battery
Notes installation shows its type.
