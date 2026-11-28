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

## Notification

"Benachrichtigen" in the battery bar makes **one normal HA automation** (`BatteryNotifyService`,
`battery-notify.ts`, pure and tested). It runs without HomeAce Studio and can be changed in HA like any
other. HomeAce keeps its id in `overlay.batteryNotify` (`{ key, entityId, options }`) and then only
brings new or gone battery devices into it.

- **Dialog** (`BatteryNotifyDialog.vue`, dummy Stand 10, fixed size): threshold, all devices or only
  those in flows, where to (HA's `notify` services right now: each phone of the companion app, "Alle
  Handys" from two phones on, other notify services, `notify.notify`, HA's own notification), message
  with the placeholders `{device} {area} {level} {threshold}` (shown in the user's language, e.g.
  `{Gerät}`, and translated back before sending), also silent devices, how often (once per device,
  once a day, at every check), "erneut bei 10 % und 5 %" (once only), quiet time, name and folder
  (default "Benachrichtigungen", made on the fly) and the label "Batterie". A preview shows the first
  message and how many follow; a warning appears above 6 messages a day. "Prüfen alle …" only shows for
  "bei jeder Prüfung" (deviation from the dummy, where it always showed: the other two need no fixed
  check). Phones show the device's own name when HA's device list has one whose slug matches the
  service (`phoneNamesBySlug`).
- **Triggers** (ids HomeAce owns: `weak`, `weak_10`, `weak_5`, `low`, `silent`, `check`): "once" uses
  `numeric_state below` per battery sensor (HA fires once when the value drops under it; a new battery
  arms it again), a state trigger `to: on` for "battery low" binary sensors and one template trigger per
  device for silent ones (newest `last_reported` of its entities older than its silent hours). "Once a
  day" checks at the end of the quiet time (else 09:00), "every check" every 1, 3, 6 or 12 hours; both
  then loop over the devices that are due.
- **Quiet time:** "once" waits until it ends (`wait_for_trigger`, lost when HA restarts at night); the
  checks simply skip it.
- **Safe text:** only the four placeholders become template variables; every other brace is removed
  from the message, device names and areas, so nothing typed can run as a template in HA. Entity IDs
  that do not look like one are left out. The target must be one HA offers at that moment (allow-list),
  options are checked on the request and on every read (`normalizeNotifyOptions`).
- **Keeping up:** on every live change (and after the battery settings change) `refresh()` rewrites
  only HomeAce's own triggers and the variable `battery_devices`; everything else the user changed in HA
  stays. When the automation is gone, HomeAce forgets it and the view says once "Die Benachrichtigung
  gibt es nicht mehr"; "Benachrichtigen" is offered again.
- **Bar:** without an automation the button "Benachrichtigen"; with one a switch (on/off through the
  normal entry action) and "Benachrichtigung an/aus", which opens the automation with "‹ Batterien".

## Demo

The sorting part of the demo home has battery devices at different levels; "Guest room motion sensor"
stopped reporting 4 days ago, "Kids room thermostat" 15 hours ago (silent with a thermostat rule of 12 h).
It offers the notify services `mobile_app_pixel_8`, `mobile_app_iphone`, `telegram_family` and
`notify`; there are no phone devices, so the dialog shows the service names ("Pixel 8", "Iphone").

## To check on a real HA

`last_reported` arrives for Zigbee devices (ZHA, Zigbee2MQTT) when the value does not change; a Battery
Notes installation shows its type. The notification: HA accepts the automation as built (templates,
`numeric_state` on many entities, the silent template triggers), a message really arrives on the phone
with the placeholders filled, phone names come from the device list, and a deletion in HA brings
"Benachrichtigen" back.
