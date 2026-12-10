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
  still reports motion is alive. `unavailable` / `unknown` count as no report. When **every** entity is
  unavailable or unknown, `unavailableSince` says since when (their newest `last_changed`); the view
  then says "Nicht erreichbar seit …" instead of "Noch kein Lebenszeichen".
- **Silent** when the last report is older than the first matching rule's hours, else `restHours`
  ("Alle anderen", 3 days). Rules look at a label (id), a device type or an area (id), so renaming them
  in HA keeps the rule, or at a piece of text the device name contains, in any case ("Name enthält";
  owner 28.11.: HomeAce cannot put labels on devices yet, a name pattern like "schalter" always works). Durations: 12 h … 14 days (`SILENT_HOURS`).
- **Weak** below `lowPercent` (30 %) or when the binary sensor says low. The counts call a silent device
  silent, not weak (its value is probably old).
- **Device type** from what HA knows: an actor domain first (climate → thermostat, lock, cover, valve,
  light, switch), else the device classes of its sensors (water, smoke, window, door, motion,
  temperature/humidity), event entities → button, else `other`. **Kind**: actor when it has something
  to switch (`ACTOR_DOMAINS`), else sensor.
- **Folder** of its entities (HomeAce Studio's own category scope), a regular entity before the
  diagnostic battery. **Used by**: automations, scripts and scenes from the dependency index that name
  one of its entities; never HomeAce's own battery notification (it names every device, so it would
  put a hint into its own flow for each one, count every device as "in Abläufen" and make "nur Geräte,
  die in Abläufen stecken" cover all; owner's test 28.11. with ~80 devices).
- **Watched** (`isWatched`): "Nicht überwachen" per device leaves it out of the numbers, the
  notification and the hints; the view folds such devices at the end ("N nicht überwacht · zeigen").
  **Phones and tablets of the companion app** (battery sensor from `platform: mobile_app`, `isPhone`)
  are left out by default: they are charged every day, a message would be noise (owner 28.11.). PV or
  home storage is no separate switch: HA does not mark it reliably (one shows up as a temperature
  sensor, another as "other"), "Nicht überwachen" covers it.
- **Battery type:** the one the user entered wins; else the sensor of the HACS integration
  "Battery Notes" (`platform: battery_notes`, entity ID ending in `_battery_type`), when installed.

## Settings

Once for the whole home (owner 28.11.), in `overlay.battery`: `lowPercent`, `restHours`, `rules`, `types`
and `watch` (both by device id; `watch` keeps only choices that differ from the default: `false` for a
device left out, `true` for a phone watched after all, at most 1000). `normalizeBatterySettings` checks them on every read and write: unknown fields and rule
kinds are dropped, numbers out of range fall back, at most 20 rules, rule values and battery types are
plain text (`cleanText` from `core/`, at most 64 / 40 characters), device ids must look like ids. The
DTOs refuse wrong input before that (400). Not offered through the AI access (MCP).

## Notification

"Benachrichtigen" in the battery bar makes **one normal HA automation** (`BatteryNotifyService`,
`battery-notify.ts`, pure and tested). It runs without HomeAce Studio and can be changed in HA like any
other. HomeAce keeps its id in `overlay.batteryNotify` (`{ key, entityId, options }`) and then only
brings new or gone battery devices into it.

- **Dialog** (`BatteryNotifyDialog.vue`, dummy Stand 10; `DialogFrame` with a fixed size, labels above
  the fields, the three on/off choices as rows with their switch on the right): threshold, all devices or only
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
  arms it again), a state trigger `to: on` for "battery low" binary sensors and **one** hourly
  `time_pattern` for silent ones: it reports the devices whose newest report (or, all unavailable, the
  moment they became so) lies between their silent hours and one hour more, so each device once, in
  the hour it goes silent. Until 28.11. it was one template trigger per device, which made the
  automation unreadable with ~80 devices; if HA is off exactly in that hour, that one message is lost
  (the view still shows the device). The run first decides which devices it reports (`battery_due`),
  then waits for the quiet time, then sends one message per device. "Once a day" checks at the end of
  the quiet time (else 09:00), "every check" every 1, 3, 6 or 12 hours; both then loop over the
  devices that are due. Only watched devices are covered.
- **Run by hand** ("Ausführen" in HomeAce, "Aktionen ausführen" in HA): HA passes no trigger, so the
  run reports every device due right now, like the daily check, without the quiet time. The
  automation's description says so; HomeAce asks first and names the number of messages (owner
  28.11.: test6 aborted with "for_each must be a list"; checked in a throwaway HA 2026.12.0b2).
- **Quiet time:** "once" waits until it ends (`wait_for_trigger`, lost when HA restarts at night); the
  checks simply skip it. After waiting, each device is looked at once more (`STILL_DUE`): one that got a
  new battery meanwhile is left out (up to 0.15.3 it was reported as silent), one that cannot be read
  stays in.
- **Safe text:** only the four placeholders become template variables; every other brace is removed
  from the message, device names and areas, so nothing typed can run as a template in HA. Entity IDs
  that do not look like one are left out. Every target must be one HA offers at that moment (allow-list),
  options are checked on the request and on every read (`normalizeNotifyOptions`).
- **Words (issue 15):** the dialog's text is for a percentage. A device that only says "battery low" and
  one that went silent have a fixed sentence of their own in the five languages (`WORDS`; the preview
  has the same ones in the locales), and the title of a silent one is "Gerät still": whether the battery
  is to blame, HomeAce does not know. `({area})` disappears without an area. Title and message decide by
  `battery_level`, which every automation of layout 4 has, so they fit into an existing one.
- **Targets (0.15.0-preview.3, owner's exception to Preview rule 3):** one or more, ticked in a list
  (`NotifyTargetList`): each phone, "Alle Handys" (covers the phones, also new ones; they show ticked
  and greyed out), other notify services, HA's notification. The automation keeps them in the variable
  `battery_targets` ("persistent" or a `notify.…` service; "Alle Handys" becomes the phones HA has, kept
  up to date by `refresh()`) and sends one message per target through a `choose`: HA's notification, or
  `action: "{{ repeat.item }}"` only when the name matches `^notify\.[a-z0-9_]+$`, so even a changed
  variable can never call another service (checked in a throwaway HA: `light.turn_on` in the list is
  skipped). "Ziele ändern" next to the switch changes only that variable.
- **Keeping up:** after live changes, at most once a minute (`NOTIFY_REFRESH_GAP_MS`: the first at
  once, the last of a busy minute at its end; each look reads the whole home), and at once after the
  battery settings, a "Nicht überwachen" change or "Ziele ändern", `refresh()` rewrites only
  HomeAce's own triggers, the variables `battery_devices` and `battery_targets`, and a title, message or
  loop that still is exactly what HomeAce wrote up to 0.15.3 (`withCurrentParts`); everything else the
  user changed in HA stays. A call while one runs is not dropped: one more run follows. The write
  is kept as a HomeAce version (`recordSaved`), not as a change from outside HomeAce. The entity ID is
  looked up by the config id each time (`withCurrentEntityId`), so a rename in HomeAce or in HA keeps
  the jump, "Ausführen" and the own automation out of "betrifft N". The variable `homeace_format: 4` marks
  the layout. Layouts 2 (0.15.0-test6) and 3 (up to 0.15.0-preview.2, one target in the actions) are
  rebuilt once from their options (name and id kept); an automation without a
  marker (earlier test builds) is left as it is, delete and set it up again. When the automation is gone, HomeAce forgets it and the view says once "Die Benachrichtigung
  gibt es nicht mehr"; "Benachrichtigen" is offered again.
- **Bar:** without an automation the button "Benachrichtigen"; with one a switch (on/off through the
  normal entry action) and "Benachrichtigung an/aus", which opens the automation with "‹ Batterien",
  plus "Ziele ändern"; the two stay together. Owner 29.11.: in one line the whole right group sits on
  the right; once it wraps under the filters, its fields start on the left and only the notification
  goes right (measured in `BatteryToolbar`, CSS cannot tell a wrapped line).

## Demo

The sorting part of the demo home has battery devices at different levels; "Guest room motion sensor"
stopped reporting 4 days ago, "Kids room thermostat" 15 hours ago (silent with a thermostat rule of 12 h).
"Attic motion sensor" is unavailable since 20 hours. Two phones of the companion app ("Pixel 8" at
15 %, "iPhone") are left out by default. It offers the notify services `mobile_app_pixel_8`,
`mobile_app_iphone`, `telegram_family` and `notify`; the dialog names the phones after their devices.

## To check on a real HA

`last_reported` arrives for Zigbee devices (ZHA, Zigbee2MQTT) when the value does not change; a Battery
Notes installation shows its type. The notification: HA accepts the automation as built (templates,
`numeric_state` on many entities, the hourly silent check with `expand` and `last_reported`), a
message really arrives on the phone
with the placeholders filled, phone names come from the device list, and a deletion in HA brings
"Benachrichtigen" back.
