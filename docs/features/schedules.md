# Schedules (schedule helper)

HA's `schedule` helper: a week of time blocks; the entity is `on` while a block runs. Since 0.17.0 HomeAce creates
and edits schedules with a week editor (dummy v82, owner 10.12.2026): days as rows, the time running across, each
block dragged by its anchors, its details beside the week, no dialog per value. It is a storage helper like the
others ([helpers.md](helpers.md)): create, settings, copy and delete take the same ways; only the settings are the
week instead of fields.

## Where what lives

| What | File |
| --- | --- |
| HA's week, limits, the strict check of every input (shared) | `core/schedules/scheduleFormat.ts`, `scheduleCheck.ts` (`readScheduleWeek`, `dataProblem`, `keptOf`) |
| Times `HH:MM[:SS]`, typed times ("6", "630", "06.30") | `core/schedules/scheduleTime.ts` |
| Blocks in seconds of the week: join over midnight, split again, groups, placement, running now | `core/schedules/scheduleBlocks.ts` |
| Backend: payload, settings, messages | `backend/src/helpers/helper-payload/create-payload.ts` (`schedulePayload`), `stored-helper.ts`, `helpers.service.ts` (`SCHEDULE_MESSAGES`, `timeZone`) |
| Demo: `schedule/*`, the entity's state | `backend/src/demo/fake-ha/schedules.ts`, examples in `demo/demo-home.ts` (`scheduleWeek`) |
| Editor state without the DOM (choose, drag, keys, typing, days, extras) | `frontend/src/composables/schedules/useScheduleEditor.ts` |
| What the time line draws (rows, blocks with tones, legend, drop and sign while dragging); the now-line | `frontend/src/composables/schedules/useScheduleTimeline.ts`, `useScheduleNow.ts` |
| The week editor, the details (days and "Ändern", Von / Bis), the extras | `frontend/src/components/helpers/schedules/ScheduleEditor.vue`, `ScheduleBlockPanel.vue` (`ScheduleDayFields.vue`, `ScheduleTimeFields.vue`), `ScheduleExtras.vue` |
| The time line with anchors (new pattern, reused by the planner) | `frontend/src/components/common/timeline/AnchorTimeline.vue`, `frontend/src/types/timeline.ts`; gestures and labels by width in `composables/timeline/useTimelinePointer.ts`, `useTimelineLabels.ts` |
| Texts (ranges, durations, why not), "now" on HA's clock | `frontend/src/utils/schedules/scheduleText.ts`, `scheduleNow.ts` |
| "Ändern: Alle gewählten Tage \| Nur Mo" (kept per user) | `PREFERENCES.scheduleEditScope`, `settingsStore.scheduleEditScope` |

## HA's format (lab 10.12.2026 on 2025.8.0, 2026.11.3, 2026.12.0: all the same)

- WS `schedule/list · create · update (schedule_id) · delete`; seven keys `monday` … `sunday`, each a list of
  `{ from, to, data? }`. `update` replaces the whole schedule (name included).
- HA writes times as `HH:MM:SS` (also from `6:00`), keeps seconds, sorts each day. `24:00:00` only as an end.
- HA refuses: `from == to`, `from > to`, `24:00` as a start, `25:00`, overlapping blocks, unknown fields, an
  empty name, values of `data` that are lists, objects or `null`. It accepts touching blocks, an empty week,
  96 blocks a day, **any** key in `data` (also `"Mode X"` and `""`) and texts over 255 characters.
- `data` exists since 2025.8.0 at the latest (the oldest HA we support), so nothing is needed for older HA.
- The running block's `data` become attributes of the entity. A key `icon` replaces the entity's icon,
  `editable` and `next_event` override HA's own attributes; `friendly_name` does not win.
- **Midnight:** a block Fri 16:30 – Sat 01:00 is stored as Fri 16:30–24:00 and Sat 00:00–01:00. The entity stays
  `on` through midnight (`last_changed` unchanged, only attributes change), but before midnight `next_event` says
  00:00. So HomeAce works out "an bis …" from the joined block, never from `next_event`.
- The entity runs on HA's time zone (`get_config` → `time_zone`), not the browser's.

## Rules

- **The backend checks every input before HA** (`readScheduleWeek`, fresh object, allow-list): only the seven
  days; per block only `from`, `to`, `data`; times strict `HH:MM[:SS]`, `24:00` only as an end, `from < to`, no
  overlap, at most `SCHEDULE_MAX_BLOCKS_PER_DAY` (100) blocks a day; extras: keys `^[a-z_][a-z0-9_]{0,49}$`, not
  `next_event`, `editable`, `friendly_name`, `icon`; at most 20 per block; values text (≤ 255), number (finite) or
  yes/no. `__proto__` is always refused. Keys and long texts HA already has stay as they are (`keptOf`), so a
  schedule made elsewhere can still be saved. A refusal answers `400` with one of the `SCHEDULE_*` messages
  ([api.md](../api.md#post-apihelpers)), and nothing reaches HA.
- **Join only over midnight, only with the same extras** (exact JSON); touching blocks on the same day stay two.
- **Groups** ("same time, same extras on several days") are only for the display and for "Alle gewählten Tage";
  nothing of them is stored.
- **Round trip:** HA → editor → HA without a change gives exactly the same, seconds included (tests in
  `core/schedules/__tests__/scheduleBlocks.spec.ts`). The backend leaves an empty `data` out when reading (HA does
  too), so an opened schedule never looks edited.
- **"Ändern: Alle gewählten Tage | Nur …"** is the user's choice and stays (also after a reload) until changed;
  nothing of it goes into the schedule. In "Nur …" a click chooses only the one block; the other days with the
  same time are only framed dashed, and their day button chooses them.
- YAML schedules are read-only: `schedule/list` does not have them, so the settings answer `404` and saving is
  impossible, as for every YAML helper.
- The editor snaps to 15 minutes when dragging, with the arrow keys and with −/+; typed times keep what is
  typed (also seconds).

## The week editor

`ScheduleEditor` (`v-model` = HA's week) draws the week with `AnchorTimeline` and puts `ScheduleBlockPanel` beside
it (container from 600 px, else below). In the settings tab the week uses the full width of the detail (no 980 px
cap like the flow, owner 13.12.): more room per hour, finer dragging; the details keep 290 px. There the rows
grow with the window height (`clamp(40px, (100dvh − 440px) / 7, 72px)`), in the dialog 48 px, on phones 34 px.

| Gesture | Effect |
| --- | --- |
| Drag a block | move it, also to another day; with "Alle gewählten Tage" the whole group |
| Drag an anchor | longer or shorter; the end dragged into a later row runs over midnight |
| Drag on a free spot | a new block, over several rows one per day; a click adds one hour |
| Arrow left/right | 15 minutes (Shift: only the end, Alt: only the start) |
| Arrow up/down | a day earlier or later |
| Del / Backspace | delete (the group or the block) |
| Escape | end the drag (never the dialog), or unchoose |

While dragging, the rows the block would touch light up (dashed, the one under the pointer solid, the others step
back) and a sign says "Loslassen: …" or, in grey, why not, like every drop area of the app.

Colours: blocks without extras in the accent, each set of extras the next of `--flow-if`, `--flow-when`,
`--kind-script`, `--kind-scene`; a legend below names them. The chosen block is filled with the accent (text in
`--on-accent`), its group framed in the accent, "Nur …" twins dashed. The now-line is red with a triangle at each
end and follows HA's time zone (`GET …/settings` → `timeZone`; without one the browser's time).

The details: nothing chosen → the state now ("Jetzt an bis Sa 01:00", the values in effect) and how to start; a
block chosen → "Tage" (chips: on, twin, free, pale with the reason), "Ändern", Von / Bis (typed; Bis before Von
means over midnight; −/+ only below the week), the summary with the duration, how HA stores it when it spans
midnight, and the extras (name, value as text, number or yes/no, "+ Zusatzwert").

## Pitfalls

- `next_event` stops at midnight; never show it as "an bis".
- A block's `end` may exceed one week (Sunday into Monday); `dayOf` wraps, `piecesOf` splits.
- The demo's state is worked out when a schedule is seeded, created or changed, not by a clock: it does not
  switch by itself while the demo runs.
- Extras are a plain object: ask `Object.hasOwn(data, key)`, never `key in data` (that also finds
  `constructor`, `toString` … of the prototype and calls a free name taken).
