# Helpers

HA has two kinds of helpers, and HomeAce Studio treats them differently. Group, template and "Schalter
als …" helpers are config-entry helpers HomeAce Studio can write too ([group helpers](#group-helpers), UI in
[Group helpers in the UI](#group-helpers-in-the-ui); [template helpers](#template-helpers);
[Schalter als …](#schalter-als--switch_as_x)):

| Kind | Domains | Create, settings, copy, delete here | How the backend tells them apart |
| --- | --- | --- | --- |
| **Storage helpers** (HA keeps them in its storage collections) | `input_boolean`, `input_button`, `input_number`, `input_text`, `input_select`, `input_datetime`, `counter`, `timer`, `schedule` (0.17, [schedules.md](schedules.md)) | yes | registry `platform` is one of `HELPER_TYPES` |
| **Group helpers** (a config entry of the integration `group`) | the members' kind: `light`, `sensor`, `switch` … (13 kinds) | yes, through HA's own dialogs ([below](#group-helpers)) | registry `platform: group` with a `config_entry_id`, that entry is of `group`, and the entity's `unique_id` is the entry ID |
| **Schalter als …** (a config entry of `switch_as_x`) | `light`, `cover`, `fan`, `lock`, `siren`, `valve` | create and delete through HA's dialog, settings read only ([below](#schalter-als--switch_as_x)) | registry `platform: switch_as_x`, `unique_id` is the entry ID, `options.switch_as_x.entity_id` names the switch |
| **Template helpers** (a config entry of the integration `template`, 0.17) | the kind: `sensor`, `binary_sensor`, `switch` … (20 kinds) | sensor and binary sensor yes; the other kinds read and delete here, change in HA ([below](#template-helpers)) | registry `platform: template` with a `config_entry_id`, that entry is of `template`, and the entity's `unique_id` is the entry ID |
| **Other config-entry helpers** (utility_meter, derivative, …) | ordinary domains like `sensor` | no, only list, move, properties ("later" note in the settings tab) | `config_entries/get` of type `helper` (`entry.mapper.ts` `detectKind`) |

## Where what lives

| What | File |
| --- | --- |
| "Neuer Helfer" dialog (type, name, icon, folder, settings) | `frontend/src/components/helpers/NewHelperDialog.vue` (tiles `NewHelperTypes.vue`, "Template" `templates/NewTemplatePart.vue`, required fields `composables/helpers/useNewHelperRequired.ts`) |
| Settings fields per type, shared by the dialog and the tab | `frontend/src/components/helpers/HelperSettingsFields.vue`; which fields each type has in `constants/helperFields.ts` (`HELPER_FIELDS`); a timer's duration in `TimerDurationField.vue` |
| "Einstellungen" tab (first tab of every helper), teleported save footer | `frontend/src/components/helpers/HelperSettingsView.vue` |
| Checks while typing, never stricter than the backend | `frontend/src/utils/helperSettings.ts` (`helperSettingsProblem`, `badOptionIndexes`) |
| Types, icons, form defaults (same as the backend's) | `frontend/src/constants/helpers.ts` |
| Which helpers are deletable / copyable / editable | `frontend/src/utils/entries/entryActions.ts`, `DELETABLE_HELPER_DOMAINS` in `constants/entries.ts` |
| `POST /api/helpers`, `GET/PUT /api/helpers/:id/settings`, `DELETE /api/helpers/:id` | `backend/src/helpers/helpers.controller.ts` |
| Create, delete, settings, copy | `backend/src/helpers/helpers.service.ts` |
| Settings checks and mapping (camelCase UI ↔ HA field names) | `backend/src/helpers/helper-payload/` (`settings.ts` reads and checks, `create-payload.ts` builds, `stored-helper.ts` edits and copies) |
| HA calls (`<type>/create · list · update · delete`, registry) | `backend/src/helpers/repositories/ha-helpers.repository.ts` |
| Value: kinds, commands, reading HA's state; the check of a new one | `core/helpers/helperValue.ts`, `core/helpers/helperValueCheck.ts` (backend and form run the same) |
| Value: `GET/POST /api/helpers/:id/value`, the table of services, whether HA took it | `backend/src/helpers/values/` (`helper-value.service.ts`, `helper-value-call.ts`, `helper-value-taken.ts`) |
| Password helpers: what the browser gets instead of the value ([below](#password-helpers)) | `backend/src/hidden-texts/`, `core/helpers/hiddenText.ts` |
| Value in the demo, like HA | `backend/src/demo/fake-ha/helper-values.ts` |

## Value

"Wert" (0.18) sets the value of six kinds: `input_number`, `input_text`, `input_select`,
`input_datetime`, `counter`, `timer`. YAML helpers too: setting a value is no change to their settings.
`input_boolean` keeps its switch and `input_button` its "Ausführen" ([entry-actions.md](entry-actions.md)).

**Order of a `POST`:** kind from the entity ID → is the command one of this kind → read HA's state fresh →
`checkHelperValue` → one service call → read the state again → compare. The first two steps refuse without
asking HA.

| Kind | Commands | HA's services | `value` |
| --- | --- | --- | --- |
| `input_number` | `set` | `set_value` | a number |
| `input_text` | `set` | `set_value` | a text |
| `input_select` | `set` | `select_option` | one of `options` |
| `input_datetime` | `set` | `set_datetime` | `{ date?, time? }`, one part or both; a part left out keeps its value |
| `counter` | `set`, `increment`, `decrement`, `reset` | `set_value`, the others by the same name | a whole number for `set`, nothing else |
| `timer` | `start`, `pause`, `cancel`, `finish` | by the same name | `HH:MM:SS` for `start` (optional, for this once), nothing else |

**Rules**

- The table is fixed in `helper-value-call.ts`. A request names a command, never a service, a domain or a
  field; the value that goes to HA is built anew by the check.
- **Never in the log, never in an answer's text:** the value. A text helper may hold a password, and HA's own
  refusals quote what was sent. So `HaCommandError` stops in `HelperValueService`; the log gets the entity
  ID, the command and HA's error code.
- **A text's pattern is not run in the backend:** it is a foreign regular expression, and one can hold up the
  whole server. HA 2026.12.3 checks it and keeps the old text without a word, which reading again notices
  (`HELPER_VALUE_NOT_TAKEN`); 2025.8.0 does not check it at all.
- A helper is "not available" when HA has no state for it or the state lacks the attributes of its kind
  (HA drops them then). "unknown" is a value not set yet: it can be set.
- Whether HA took it, the state before and after says (`helper-value-taken.ts`). A state that moved to
  something else counts as taken: an automation may react at once. If not: `HELPER_VALUE_NOT_TAKEN` for a text
  with a pattern (its text asks about it), `HELPER_VALUE_REFUSED` for everything else.
- One user's "+" twice in a row is two calls; HA counts, not HomeAce.

**What HA does** (measured 2026-12-29 on 2026.12.3 and 2025.8.0, the same on both unless said; the check
rests on it, `scripts/ha-check/checks-helper-values.mjs` watches it):

| Call | HA |
| --- | --- |
| number between two steps (7 at step 5) | takes it, so HomeAce does too |
| number outside the limits, foreign option, no real day or time | refuses with a text that quotes the value |
| text too short or too long | keeps the old one, answers "ok", writes the value into HA's log |
| text off its pattern | 2026.12.3: keeps the old one, answers "ok", writes the value into HA's log. It only looks from the start: `[a-z]+` takes "abc1", not "ABC" or an empty text. 2025.8.0: takes any text |
| length of a text | counts characters, an emoji is one; a state holds 255 |
| date | from year 1 to 9999; 2025.8.0 refuses 0001-01-01 for a helper without a time |
| counter: value that is no multiple of the step | refuses, even the start value (start 1, step 2) |
| counter: value below 0 without a minimum | 2026.12.3 takes it, 2025.8.0 refuses; `decrement` goes there on both |
| counter: `increment` past the maximum | stops at the maximum; at the limit nothing happens, answer "ok" |
| timer: `pause` when idle or paused, `cancel` and `finish` when idle | nothing happens, answer "ok" |
| timer: `start` when paused | goes on with the rest; with a duration it starts anew with that one |
| timer: `start` when active | starts anew, with the duration or the rest it last went on with |
| timer: `cancel` / `finish`, active or paused | both end it; only `finish` fires `timer.finished`, which automations wait for (read in HA's source) |
| timer: `start` with `00:00:00` | starts with its own duration; HomeAce refuses it |
| disabled helper | no state; the call does nothing, answer "ok" |

HomeAce refuses what HA would drop without a word before it calls: `HELPER_VALUE_INVALID` for what was typed,
`HELPER_VALUE_NOT_NOW` for a counter at its limit or a timer in the wrong state.

A start value a number goes back to with every restart (`initial`) is in its state. For a text, a selection
and a date HA names it nowhere in the state, so there `GET` cannot tell.

### The tab "Wert"

Second tab of a helper's detail, only for the six kinds (`useDetailTabs` asks `valueHelperKindOf`; an on/off,
button, schedule or group helper does not get it).

| What | Where |
| --- | --- |
| The tab: states (disabled, loading, error with "Erneut versuchen", unavailable), one card "Wert" | `components/helpers/value/HelperValueView.vue` |
| "Jetzt", the password mask, the number's start value | `HelperValueNow.vue`, `composables/helpers/useHelperValueText.ts` |
| Field and "Setzen" (number, text, date/time, counter) | `HelperValueTyped.vue`, `HelperValueField.vue` |
| Selection, counter buttons, timer buttons | `HelperValueSelect.vue`, `HelperValueCounter.vue`, `HelperValueTimer.vue` |
| Read, send, what was typed, toasts | `composables/helpers/useHelperValue.ts`, `stores/helperValueStore.ts`, `services/helperValuesService.ts` |
| Same, empty or wrong before the click (core's `checkHelperValue`) | `utils/helpers/helperValueForm.ts`, `composables/helpers/useFormProblem.ts` |
| A text's pattern, tried in the browser | `utils/helpers/textPattern.ts` (reading it), `textPattern.worker.ts`, `textPatternGate.ts`, `composables/helpers/usePatternCheck.ts`; worker with a time limit: `utils/worker/askWorker.ts` (also the theme gate) |
| "Darauf reagiert …": switched-on automations with the helper as trigger | `composables/helpers/useHelperValueReaction.ts` |

**Rules**

- "Jetzt" and an untouched field follow HA (the entry's `state` changes, for a password helper its
  `stateChangedAt` → read again); what was typed stays
  until it is set. Switching the tab or the entry drops it, closing the browser tab asks first.
- One command per helper at a time; the lock lives in the store, so it holds across tabs. After a failed
  command HA is read again **before** the buttons are free, so "+" cannot count twice.
- A text off its pattern is never sent: HA would write it into its log. The pattern is read as HA does
  (from the start only). Where the browser cannot read it the same way (`\b`, `\A`, `(?i)` …) a hidden
  text is not sent and says why, an open one is, and HA decides.
- **The pattern runs in a Web Worker only, never in the page**, also not as a fallback: it is a foreign
  regular expression and can run for minutes. No answer within 250 ms (`PATTERN_TIME_LIMIT_MS`) or no
  worker: nothing is sent, open or hidden, and the field says to set the value in Home Assistant. While the
  pattern is asked nothing is sent; button and field keep the look of the last answer (`data-checking` on
  the button), so nothing flickers. Loading the worker's file is not counted in the limit.
- A number field holding "-" or "1e" reads as `""`: the draft marks it (`isUnreadable`, from
  `validity.badInput`), so it says "Please enter a number" instead of "enter a value".
- A password text shows eight dots unless the eye is clicked; no toast, message or log holds it. Everywhere
  else its value does not even reach the browser ([Password helpers](#password-helpers)).
- No running countdown for a timer; "Fortsetzen" is `start` without a duration.

### Password helpers

A text helper in the mode "Passwort" (`input_text`, `mode: password`) shows its value in one place: the tab
"Wert", behind the eye. Everywhere else the browser does not get it (0.18, owner 29.12.); the UI says
"verdeckt" (`common.valueHidden`).

**One place decides**, `backend/src/hidden-texts/`; everything that answers with a state asks there:

| What | File |
| --- | --- |
| Which state stays hidden: now (`isHiddenNow`, `shownState`), or kept in a scene, version or run (`hidesRecordOf`) | `hidden-text.ts` |
| The same where no states are at hand (versions, runs) | `hidden-texts.service.ts` |
| A scene's value on its way through the browser and back | `scene-values.ts`, `sealed-value.ts` |
| What a run says ([run-history.md](run-history.md#rules)) | `traces/hidden-run-values.ts` |
| The mode's meaning and the field's name, shared with the frontend | `core/helpers/hiddenText.ts` |
| The guard: a helper with a conspicuous value, then every GET route of the app, the live messages and the answers to changing a scene | `hidden-texts.sweep.spec.ts` |

**Rules**

- **A mark, never a word in place of the value:** `state: ""` with `isStateHidden: true`. Whatever takes over a
  state (a condition, a suggestion, a scene) must ask for the mark; "verdeckt" is written only on screen.
- **In doubt hidden:** only the mode `text` counts as open. A text helper without a mode, with one HA may add, or
  one HA does not know right now (starting, deleted, disabled) hides its value; scenes and versions then say
  "verdeckt, Helfer nicht mehr bekannt" (`hiddenInRecordsOf`, `common.valueHiddenGone`). `unavailable` and `unknown` are
  HA's words and stay.
- A value kept **as** a password stays hidden in scenes, their versions and the start of a run, though the helper
  is an open text by now. What a condition of an old run compared and its errors go by today's mode: whoever
  sets the helper to "Text" opens those.
- Out sealed, back sealed: a scene's hidden value is never taken from the browser in the open
  ([scenes.md](scenes.md)).
- "Und wenn" with such a helper offers "Zustand ist …" (`utils/flow/conditionChoices.ts`): the block goes in
  without a state and its field asks for one; what the user types there is his own text and shows.
- A new endpoint that answers with a state goes through `shownState`. The guard walks the router, so it finds
  a forgotten one by itself when it answers for the test home.

**What still shows it:** a text typed into an automation or script, and its versions; formulas ("Ergebnis
jetzt"), because HA works them out and the result may be anything; other entities that copy the value (a
template sensor); an error of a run in the cases [run-history.md](run-history.md#rules) names.

## Flows

- **Create:** `buildHelperPayload` checks per type → `<type>/create` → wait for the entity (HA registers it
  a moment later, `waitForEntityId` with a few retries) → sort into the folder
  (`CategoriesService.assign`, scope `helpers`). If the entity never shows up, the helper still exists.
  Only the folder is missing, and the answer falls back to `<type>.<id>`.
- **Settings:** `helperSettingsOf(type, stored)` maps HA → form. `buildUpdatePayload` maps form → the
  **whole** stored helper for `<type>/update`, because HA replaces it. Name, icon and fields the form does
  not show are sent along unchanged.
- **Copy** (duplicate): `buildCopyPayload` = everything stored with a new name, then folder, labels and
  area. HA starts its value fresh.
- **Delete:** `<type>/delete`, then own extras (favorite, note) and the category if it became empty.
- An invalid setting throws `HelperSettingsError(field)` → `HELPER_SETTINGS_INVALID` with
  `params.field`, so the UI can name the field.

**The "Einstellungen" tab** (owner, 05.12., 0.16.0) is laid out like "Eigenschaften" (`EntryProperties`): no
heading "Einstellungen" under the tab of that name, one section per topic, each a heading (15px, 700) and its
own card (`FormSection`; in the dialog flat, `isFlat`). The fields share a row in pairs and stand one below
the other in a narrow column (`FormField isHalf`, [layout → Edit fields](../ui/layout.md#consistency)).
`HelperSettingsFields` with `hasSections` groups the fields by their `section`:

| Type | Sections |
| --- | --- |
| Number (`input_number`) | "Wertebereich" (Minimum, Maximum, Schrittweite), "Anzeige" (Einheit, Darstellung) |
| Text (`input_text`) | "Länge" (Mindest-, Höchstlänge), "Eingabe" (Anzeige, Muster) |
| Selection (`input_select`) | "Auswahl" (Optionen) |
| Date/time (`input_datetime`) | "Datum und Uhrzeit" |
| Counter (`counter`) | "Zählen" (Startwert, Schrittweite, Minimum, Maximum), "Verhalten" (Neustart) |
| Timer (`timer`) | "Ablauf" (Dauer, Neustart) |
| Schedule (`schedule`, 0.17) | no section: the week editor fills the tab ([schedules.md](schedules.md)); in the dialog under "Wochenplan" |
| On/off, button | no section, only "Keine weiteren Einstellungen nötig." |

Group helpers: "Art der Gruppe" (`GroupSettingsView`), then "Mitglieder" and "Verhalten" (`GroupFields` with
`hasSections`; "Mitglieder verstecken", "Alle Entitäten", a sensor's "Typ" and "Nicht-numerisch ignorieren").
The draft of a new group (`NewGroupView`) has the same sections, with "Identität" (name, folder, kind) first,
since there the kind is a required field next to the name. On a wide screen (`CardColumns`) "Mitglieder", the
drop area for entities dragged from the list, stands left under "Art der Gruppe" / "Identität", close to the
list, and "Verhalten" right (0.17.0, Fund 31); both pages place the sections through the `part` of
`GroupFields` (`members` or `behavior`; both without it). Narrow and on a phone the order stays Art der
Gruppe / Identität, Mitglieder, Verhalten. The "Neuer Helfer" dialog stays flat as before (it
has no "Einstellungen" heading and no outer card): without `hasSections` the section wrappers are
`display: contents`.
Problems (min/max, a circle, left-out members) stay where they were, above or below the sections.

## Rules

- The frontend check (`helperSettings.ts`) shows problems while typing and marks the fields red. It must
  never refuse what the backend accepts. The backend is the authority.
- Timer durations: HA stores `0:05:00`, and the form gets `00:05:00` (`helper-payload/stored-helper.ts`). Since
  0.17.3 (Fund 76) the form shows the fields of the flow, hours, minutes and seconds (`TimerDurationField`, on
  `DurationFields`), in the tab and in "Neuer Helfer" alike; no "hh:mm:ss" to type. They write the text the
  backend takes (`HH:MM:SS`, 90 minutes become `01:30:00`, `joinDuration`); a text of the same length stays as it
  is, so opening never changes it. A part that is no whole number is written as typed and the check refuses it
  (`helperSettings.problems.duration`, the fields framed red), as it does more than 99 hours, which the backend
  (`DURATION_PATTERN`) does not take. Test: `TimerDurationField.spec.ts`; click case 145.
- `input_text` max length is capped at HA's own limit.
- Unsaved settings are kept per entry in `draftsStore` (`keepHelper`), so they survive switching tabs
  and entries. The tab reloads HA's settings on entity change and puts the kept draft on top; when HA's
  settings differ from the draft's `base`, the footer says so (`save.remoteChanged`). What is edited
  while a save runs stays unsaved on top of the saved settings (`sendHelper`, `sendTemplate`,
  `sendEdit` of a group; 0.17.1, [flow-editor.md](flow-editor.md#drafts-and-saving)).
- Pitfall: the settings tab (helper, group, template) is the same component for every entry. A save that answers
  after another entry was opened only drops the saved entry's draft and shows its toast; it never writes
  into the open view (that would show the old entry's settings under the new title, and the next save
  would send them to the wrong entry). The same for a load that fails late.
- **Pitfall: back to a helper while it saves** (0.16.3, 0.17.1). The user saves, goes to another tab or
  entry and back while the save runs: a load asked before the save ends answers HA's settings from before
  it. Shown, the form says "unsaved" for what is saved, "Verwerfen" shows the old value, and the next
  save writes it over the saved one. Every settings tab (helper, group; template since 0.17.0), the scene
  editor and the tiles of a blueprint flow (`BlueprintValuesView`, 0.17.1) load and save through
  `frontend/src/stores/loadOrderStore.ts`: a load waits for the save that runs (the loading text stands
  until then), and asks again when a save ended since it asked (three times at most). Before 0.17.1 only
  an answer that came after the end of the save was asked again, not one that came during it
  (counter-review Session 123, findings 2 and 4). The waiting ends by itself: every request gives up
  after a minute (`GIVE_UP_REQUEST_MS`), and a save that failed counts as ended. Click case 117. HA itself answers the saved settings right away (measured 11.12., 0 old answers
  in about 7,000 reads), so a load asked after the save is fine.
- **Save guard** (0.17.0, like the flow editor's): every settings tab (helper, group, template) sends what
  it shows as HA's settings along as `base`. When HA's differ, the backend saves nothing and answers
  `409 FLOW_CHANGED_IN_HA` (`backend/src/common/api/save-guard.ts`, compared without key order); the tab
  loads HA's settings quietly (`showChangeInHa`), keeps the edits, and the footer says
  `save.remoteChanged` instead of a toast (what the message is for instead: `useSaveRefusal`, as in
  [flow-editor.md](flow-editor.md)). Saving again sends HA's settings as `base` and overwrites them
  on purpose. No allowance for HA still loading, as for flows: HA answers the saved settings at once.

## Group helpers

HA keeps a group helper as a config entry of the integration `group`. HomeAce Studio changes it through the
dialogs HA's own UI uses ("config flows", REST below `/api/config/config_entries/`), never through a file.

| What | File |
| --- | --- |
| Create, settings, change, copy, delete, rename a member; the checks and the lock | `backend/src/helpers/groups/group-helpers.service.ts` |
| HA's dialogs and what they touch (REST `flow`, `options/flow`, `entry`; registry, states, `hidden_by`, version) | `backend/src/helpers/groups/ha-groups.repository.ts` |
| Reading HA's form and filling it in (fixed list of fields) | `backend/src/helpers/groups/group-form.ts` |
| A group in itself (pure function) | `backend/src/helpers/groups/group-circle.ts` |
| Who hid the members, put back after a save or delete (pure function) | `backend/src/helpers/groups/group-hidden.ts` |
| The kinds HomeAce Studio knows | `backend/src/helpers/groups/group-kinds.ts` |
| Request shapes | `backend/src/helpers/dto/group.dto.ts` |
| The dialogs in the demo | `backend/src/demo/fake-ha/groups.ts` |
| The device classes of a group's members, for blueprint filters (0.17.3) | `backend/src/groups/group-classes.ts` |

**A group in a blueprint (0.17.3).** While filling in a blueprint a group without a device class of its
own counts as what all its members are: a group of motion sensors fits "Bewegungsmelder"
([blueprints.md](blueprints.md), "Groups fit by their members"). The members are the list HA shows at
the group (attribute `entity_id`), not HA's settings dialog, so nothing is asked of HA per group.

**HA's dialogs.** Create: `POST flow {handler: "group"}` answers a menu of kinds, `POST flow/{flow_id}
{next_step_id: kind}` the form, `POST flow/{flow_id}` with the fields `create_entry` with `result.entry_id`.
Change: `POST options/flow {handler: entry_id}` answers the form with what is stored as
`description.suggested_value`, `POST options/flow/{flow_id}` saves. Every dialog is closed in a `finally`
(`DELETE flow/{id}`, `DELETE options/flow/{id}`; 404 there means closed already). Delete: `DELETE entry/{id}`.

**Checks, before anything is sent.** HA's dialogs check little and work on any config entry they are given,
so:

1. The client sends only the entity ID (and the settings), never an entry ID, a flow ID or a handler.
2. Registry entry of that entity: `platform: group` and a `config_entry_id`.
3. That config entry is one of `group` (`config_entries/get`), and the entity's `unique_id` is its ID.
4. After opening: HA's answer names this entry as `handler` and the entity's kind as `step_id`.
5. Flow IDs only from HA's answer. Flow and entry IDs are ULIDs (26 letters and digits) today, older ones 32;
   both are checked against `^[0-9A-Za-z]{26,32}$` before they go into a path, and encoded.
6. The handler for a new group is the fixed text `group`; an entry ID is never sent along.
7. Every field is built from a fixed list (`entities` ↔ `members`, `hide_members` ↔ `hideMembers`, `all`,
   `type`, `ignore_non_numeric` ↔ `ignoreNonNumeric`), nothing is passed through. Members: a list of at
   most 500, each an entity ID of a kind the form's selector allows, that HA has; members HA had stored
   already stay as they are (also registry IDs and gone ones). `type` from the form's own list. True and
   false only as real booleans (HA takes "yes" too).
8. Delete goes through checks 1 to 3 once more right before the call.

**Rules.**

- One group is written at a time (a promise chain in the service), also across create, change, copy,
  delete and rename.
- Leaving a field out of HA's options form changes it, so every field is always sent. A field HA requires
  that HomeAce Studio does not know refuses the save (`GROUP_ONLY_IN_HA`): such a group is set up in HA.
- `ignore_non_numeric` that HA has not stored counts as yes before HA 2026.12 and as no from 2026.12 on.
- Nothing changed: nothing is saved, since every save shows or hides all members anew.
- **Create** runs in two steps, the same for every kind and version: an empty group first (name, no
  members, nothing hidden, the kind of sum for a sensor), then, once its entity is found and checked, all
  settings through the options dialog. When the second step fails, the new entry is deleted again.
- **A group in itself** is refused before saving (`GROUP_CONTAINS_ITSELF`, the way in `params.path`). The
  graph holds group helpers (read through their own options dialog, also unavailable ones) and groups from
  YAML (their state's `entity_id`); members may be registry IDs. The same member over two ways is fine.
  When a group on the way cannot be read, nothing is saved (`GROUP_UNCHECKABLE`).
- **Hidden members.** HA sets `hidden_by` of every member on each save (`integration` or none) and on
  delete, also over what the user hid. Afterwards (about 500 ms later) the service puts it back
  (`hiddenRepairs`): what the user hid stays hidden; what another group with "hide members" holds stays
  hidden. HA lets nobody set `integration` again, so that comes back as `user`. Members taken out of a
  hiding group stay hidden unless the request names them in `showAgain`.
- **Rename a member** (`POST /api/entries/:id/rename` with references): HA keeps the old ID in a group
  helper. The new ID goes in the old one's place, through the same checks; a group that cannot be saved
  stays in `skipped`.
- **Copy**: same kind and settings under a new name; members HA does not have are left out
  (`leftOutMembers` in the answer), since only a group that has them stored already can keep them.
- No MCP tool creates or deletes groups.

### Group helpers in the UI

The list knows a group helper by `isGroupHelper` on the entry (set by `entry.mapper.ts` when the registry
entry is `platform: group` and its config entry is one of `group`; YAML groups never carry it). Such an entry
gets the group's settings tab, "Kopieren" and "Löschen" (`entryActions.ts`).

| What | File |
| --- | --- |
| Kinds, member domains per kind, fields, `NEW_GROUP_ID` | `frontend/src/constants/groupHelpers.ts` |
| Pure rules: kind of a domain, why an entity cannot join, fields per kind, order | `frontend/src/utils/groupHelpers.ts` |
| The group not in HA yet: kind from the first member, add, remove | `frontend/src/utils/newGroupDraft.ts` |
| Draft and unsaved edits (yellow dot), last read groups, notes of a copy | `frontend/src/stores/groupDraftsStore.ts` |
| Requests (`/api/helpers/groups…`, `/api/helpers/:id/group`) | `frontend/src/services/groupHelpersService.ts` |
| Members: drop area, rows with arrows, "wieder anzeigen?", missing members | `frontend/src/components/helpers/groups/GroupMembers.vue` |
| "+ Mitglied" (search over every folder and area, only fitting domains) | `frontend/src/components/common/EntityPickButton.vue` (shared with the formula window, 0.17 #7) |
| Fields of a kind ("Mitglieder verstecken", "Alle Entitäten", "Typ", "Nicht-numerisch ignorieren"; `part` = one of the two sections) | `frontend/src/components/helpers/groups/GroupFields.vue` |
| "Art der Gruppe" of a new group | `frontend/src/components/helpers/groups/GroupKindField.vue` |
| "Art der Gruppe" of an open group (the kind card) | `frontend/src/components/helpers/groups/GroupKindCard.vue` |
| The note of a group made from ticked entities ("Nicht übernommen: …") | `frontend/src/composables/groups/useNewGroupLeftOut.ts` |
| Settings tab of a group helper, the refused circle, the copy's note (a save reads the entity list again, for blueprint filters: `groupDraftsStore.sendEdit`) | `frontend/src/components/helpers/groups/GroupSettingsView.vue` |
| The draft in the detail column, and its row in the list | `frontend/src/components/helpers/groups/NewGroupView.vue`, `GroupDraftRow.vue` |
| Dropping an entity on the members (sign, flash) | `frontend/src/composables/groups/useGroupMemberDrop.ts` |
| Pre-filter: the group open next to the list, pale rows that cannot join, the sign "Mitglied", left out in "Entitäten" with a switch under the tabs | `frontend/src/composables/groups/useOpenGroup.ts` (`misfitsChoice`, `setHidingMisfits`), `frontend/src/composables/studio/useStudioData.ts` (`groupMisfitCount`, `isHidingGroupMisfits`), `EntryListHead.vue`, `EntityListRow.vue` |
| Required fields: name and "Art der Gruppe" of a new group, "Typ" of a sensor group ("*", "Noch offen: …", see `docs/ui/layout.md` → Rules) | `frontend/src/composables/groups/useGroupRequiredFields.ts` |
| Starting a draft: "+ Neu → Gruppe" and "Als Gruppe zusammenfassen" (bar and menu of ticked entities) | `frontend/src/composables/groups/useNewGroup.ts` |

**Three ways to create.** "+ Neu → Gruppe" starts a draft in the detail column (`studio.selectedEntityId` is
`NEW_GROUP_ID`, `StudioDetail` shows `NewGroupView`) and switches the list to "Entitäten", so members can be
dragged in. "Als Gruppe zusammenfassen" in the bar (`EntityBulkBar`) and the context menu of ticked
entities starts the same draft from them (`newGroupFrom`): the first one that fits decides the kind, the
others of that kind come along in tick order, the rest stays out and is named with why above the form
("Nicht übernommen: …", `draft.leftOut`, dropped from there when put in later). Disabled entities go into no
group and are only named in a toast (`group.disabledLeftOut`); the ticks are cleared. "+ Neu → Helfer →
Gruppe" does the same in `NewHelperDialog` with "+ Mitglied" only (a dialog covers the list). All create with
`POST /api/helpers/groups`; the dialog sets the icon afterwards, since HA's group form has none.

**The draft.**

- HA needs the kind when a group is created and never changes it. The kind follows the first member
  ("Automatisch") or is chosen while the group is empty; with members the select is off, since each domain
  fits one kind only. Taking the last member out of an automatic draft opens the kind again.
- The draft counts as unsaved once it has a name or a member: `NEW_GROUP_ID` is in `unsavedIds` (yellow
  dot, the browser asks before closing). It stays when another entry opens and shows as a row on top of the
  list where a helper in its folder would. An empty one is dropped when another entry opens.
- A second "+ Neu → Gruppe" or "Als Gruppe zusammenfassen" opens the started draft again and says so
  (`group.reopened`); it is never replaced, and the ticks stay.

**Editing a group.**

- The settings tab reads `GET /api/helpers/:id/group` and keeps edits in the store per entry, like helper
  settings. "In HA speichern" appears only when something changed (`sameGroupSettings`).
- Taking out a member that HA hides because of this group asks "wieder anzeigen?" with three answers; "Wieder
  anzeigen" puts it into `showAgain` of the save.
- A refused save with `GROUP_CONTAINS_ITSELF` shows the way with names and which member to take out.
- Members HA does not have are red with a sentence; they stay until taken out.
- Copy: the toast and the copy's settings say how many members were left out (`leftOutMembers`).
- Delete: "Wird benutzt von" lists flows and groups; a group with "Mitglieder verstecken" adds that its
  members are visible again afterwards (what the user hid stays hidden).
- "Entity-ID ändern" counts the places in flows and in groups apart; group helpers are rewritten like flows.

**Dragging.** The members' area lights like a flow's drop areas (dashed, solid under the pointer); the sign
"Loslassen: …" shows only while the pointer is over it, with the card's words and colour; an entity that cannot
join greys the area and the sign says why. The drag data comes from the
entity and entry rows (`usePlainEntityDrag`); the list's click and menu stay as they are.

**A member opens its details (owner, 05.12., 0.16.0).** Next to the list (a group's "Einstellungen" and the
draft, where `canDrop` is set) the name and ID of a member HA has are one button: it opens that member's
details through `detailTrailStore.jump`, and "← <group>" leads back to the group's tab (the draft: back to the
draft, which stays in the store because it has a member). Arrows and X stay buttons of their own; missing
members and the "Neuer Helfer" dialog open nothing. The hover is the one of the link rows in "Abhängigkeiten".

**Pre-filter (owner, 05.12., 0.16.0).** While a group's members are open next to the list (the draft in
`NewGroupView` or a group helper's `GroupSettingsView`; not `NewHelperDialog`, which covers the list),
`GroupMembers` puts the group into `useOpenGroup`. Every entity and entry row asks `misfitOf` (`groupMisfit`)
and is pale when the entity cannot join, with the sign's words as its tooltip (`group.drop.*`: "Passt nicht zu
einer Leuchten-Gruppe", "Schon in der Gruppe", "Diese Art passt in keine Gruppe"). The open group itself is never
pale (0.16.0-test5): it is the open one, not one to add; dropping it onto its own members still says why not,
because the drop asks `groupMisfit` directly. Pale looks the same on both kinds of rows (0.16.0-test5): symbol,
name, line below and state in `--faint`, the symbol without its kind color, an entry's switch, play button and
labels at 45 % opacity; disabled ones keep their own look and tooltip. A new group without a kind pales only what
fits no group; after the first member, what does not fit its kind; taking all members out again makes the rest
normal. Pale rows still open and drag (the sign says why a drop cannot be). With no group open nothing changes.
Only the one that showed the group takes it away (`hide(token)`), so closing one view never clears another's.

**From group to group.** `GroupSettingsView` stays when the next group is clicked and loads it; its members
leave the page meanwhile. So the rows never flash back to normal, the view calls `keep(token)` before that: the
last group stays until the next one's members show it. The owner is a plain variable, not a ref, because `show`
runs inside the members' `watchEffect`.

**Left out in the "Entitäten" tab (owner, 05.12., 0.16.0-test5).** The setting "Bei offener Gruppe unpassende
Entitäten ausblenden" (`PREFERENCES.hideGroupMisfits`, per user, on by default; "Allgemein" in the settings
window) makes `useStudioData` leave out of `visibleEntities` what cannot join at all (`noGroup`, `otherKind`) while
the filter "Entitäten" is chosen. Members already in stay, pale. The entry tabs never leave anything out, so a
click on a group in "Helfer" keeps every other helper reachable.

**The switch under the tabs (0.16.3, owner 10.12., Dummy 83).** The filter row under the scope tabs says
"N passen nicht in die Gruppe [switch] ausblenden" (`groupMisfitCount`: hidden or not, 0 without a group or outside
"Entitäten"). It works both ways while the group is open (`setHidingMisfits`, kept in `misfitsChoice`); the
setting is only its start value (`isHidingGroupMisfits` = choice ?? setting). The next owner (another group, or
none) resets the choice to the setting; the setting itself never changes. The tab count says "7/11" while they are
hidden (one rule with "Deaktivierte", see [list.md](../ui/list.md#filtering)). While something is left out
(`groupHiddenCount`), the empty-list text stays away. Members already in the group are pale with the sign
"Mitglied" (same badge as "deaktiviert"; a disabled member keeps only "deaktiviert"); rows that cannot join stay
pale without a sign, their tooltip says why.

## Template helpers

HA keeps a template helper as a config entry of the integration `template`, one entry per helper; the
entity's domain is its kind (`sensor`, `binary_sensor`, `switch` … 20 kinds). HomeAce Studio changes them
through the same dialogs as group helpers (`HaConfigFlows`, handler `template`). **Sensor and binary
sensor** are created, changed and copied here; **every kind** is listed, read (each stored formula with
its result now) and deleted here, the other kinds are changed in HA ("In HA bearbeiten" opens HA's list of
helpers, `/config/helpers`, set by `entry.mapper.ts` for entries with `isTemplateHelper`).

| What | File |
| --- | --- |
| HA's dialogs for any config-entry integration (create, options, close, delete, entries) | `backend/src/helpers/config-flow/ha-config-flows.ts` (groups use it too) |
| Reading HA's form, sections included | `backend/src/helpers/config-flow/flow-form.ts` |
| Read, create, change, copy, delete; the checks and the lock | `backend/src/helpers/templates/template-helpers.service.ts` |
| Which entities the formulas of all template helpers name: each read once and kept (0.18.0) | `backend/src/helpers/templates/template-formulas.service.ts`, [dependencies.md](dependencies.md#template-helpers) |
| Settings from HA's form, checks, the body for HA (fixed list of fields) | `backend/src/helpers/templates/template-form.ts` |
| Kinds; which ones are changed here | `core/sensors/templateCheck.ts` (the ones changed here, shared), `backend/src/helpers/templates/template-kinds.ts` (all of HA's kinds, the integration) |
| HA's words for the form (`frontend/get_translations`, config + entity_component) | `backend/src/helpers/templates/template-words.ts`, `ha-template-helpers.repository.ts` |
| Units and state classes per device class (HA's table) | `core/sensors/sensorClasses.ts` |
| Request shapes, a fresh object from the request | `backend/src/helpers/dto/template.dto.ts` (`templateSettingsFrom`) |
| The dialogs in the demo, HA's words copied | `backend/src/demo/fake-ha/template-helpers.ts`, `backend/src/demo/demo-template-words.ts` |
| "Einstellungen" tab: kind and device, then "Zustand" and "Darstellung", or the formulas read only | `frontend/src/components/helpers/templates/TemplateSettingsView.vue`; loading, saving, drafts: `composables/templates/useTemplateSettings.ts` |
| The fields, shared by the tab and "Neuen Helfer anlegen" | `frontend/src/components/helpers/templates/TemplateFields.vue` |
| One check of the settings for the form and the backend (state, device class, state class, unit, limits) | `core/sensors/templateCheck.ts` (`templateProblemOf`) |
| The form's use of it; fitting to another device class | `frontend/src/utils/templates/templateSettings.ts` |
| HA's words in the UI language (one load per language and page) | `frontend/src/composables/templates/useTemplateWords.ts` |
| Requests (`/api/helpers/templates…`, `/api/helpers/:id/template`) | `frontend/src/services/templateHelpersService.ts` |

**Checks, before anything is sent.** Like group helpers (1 to 8 above), with `template` in place of
`group`:

1. The client sends the entity ID and the settings only; a new helper also its kind and name.
2. Registry entry: `platform: template` and a `config_entry_id`; the entity's domain is one of the 20 kinds.
3. That config entry is one of `template`, and the entity's `unique_id` is its ID.
4. After opening the options dialog: HA's answer names this entry as `handler` and the kind as `step_id`.
5. Flow and entry IDs only from HA's answers, checked against `^[0-9A-Za-z]{26,32}$` and encoded.
6. Create: HA's menu must offer the kind, and the form HA answers must be that kind's.
7. Settings from a fixed list (`state`, `device_class`, `state_class`, `unit_of_measurement`): the state a
   text of at most 10,000 characters and not empty; the device class from HA's list for the kind; for a
   sensor the unit and the state class from HA's table for the device class (`core/sensors/`), a unit at
   most 32 characters without control characters. One check for this, core `templateProblemOf`
   (`templateCheck.ts`); the backend checks the types first, the form runs the same check, so the field
   names before the click what the backend would refuse. Every other field of HA's form (availability, delays,
   the device) is sent back as HA has it, sections included, never taken from the client. A field HA
   requires that HomeAce Studio does not know refuses the save (`TEMPLATE_ONLY_IN_HA`).
   A setting whose field HA's options dialog does not have is **locked** (`lockedSettings`,
   `lockedSettingsOf`): a change to it is refused (`TEMPLATE_SETTING_LOCKED`), never dropped.
8. Delete goes through checks 1 to 3 directly before the call; it works for every kind.

**Rules.**

- One template helper is written at a time (a promise chain in the service).
- Create is one step: the kind's form with name and settings. When HA makes the entry but no entity
  shows up, the entry is deleted again and the answer is `TEMPLATE_REFUSED`.
- Nothing changed: nothing is saved.
- HA refuses a form with `400` or a form with errors: that becomes `TEMPLATE_REFUSED` with the field HA
  named. HA's `500` for an entry deleted meanwhile becomes `ENTRY_NOT_FOUND`.
- Copy (sensor, binary sensor): same kind, settings, device and extra options under a new name.
- **Locked settings on older HA (0.17.0):** before HA 2026.5 the options dialog of a binary sensor has no
  device class; HA takes it only when the helper is created, and keeps it when the dialog saves (its
  options flow removes only fields of its own form). HomeAce Studio then reads the device class from the
  entity registry (`config/entity_registry/get`, `original_device_class`: the class the helper was
  created with; `device_class` is the user's own choice in HA and is not read), checked against HA's
  list for the kind. The answer names it in `lockedSettings`; saving another value is refused with
  `TEMPLATE_SETTING_LOCKED` (before, HA answered "saved" and the change never arrived). A copy takes the
  class along, HA's form for a new helper has it. The sensor has device class, state class and unit in
  both forms on every supported version. The demo plays the older dialog with
  `FakeHa.binaryDeviceClassOnlyOnCreate` (tests only).
- The render of a formula stays read only (`POST /api/templates/render`, [templates.md](templates.md)).
- HA's table of units changes with HA releases: the HA release check compares `core/sensors/` with
  `homeassistant.components.sensor.const`. A unit a newer HA adds is refused here until the table
  follows; a device class it adds takes any unit here, and HA decides.
- No MCP tool creates, changes or deletes template helpers.

### Template helpers in the UI

- The list knows one by `isTemplateHelper`, with the same check as the service (`ownEntryIdOf` in
  `helpers/config-flow/own-entity.ts`: platform, `unique_id` is the entry ID, entry one of `template`,
  a template kind; "Schalter als …" (`switchAs`) the same with `switch_as_x`), so a row never offers what
  the backend refuses; it says "Template" in the second line, can be deleted, and sensor and binary sensor can be
  copied (`entryActions.ts`, `helperType.ts`).
- "Einstellungen" (`TemplateSettingsView`): the card "Art des Templates" with HA's word for the kind and
  the device. Sensor and binary sensor: HA's "Zustand" in the formula editor with "Ergebnis jetzt", and
  "Darstellung" in a card of its own (device class, state class side by side, the unit below; a list when
  the device class has one, else a free field with suggestions). A wrong unit or state class is named at
  once and blocks "In HA speichern", like a helper's settings. Edits survive switching tabs and entries
  (`draftsStore.keepTemplate`). A locked setting (`lockedSettings`, older HA) shows as a locked
  field with HA's value and the note "Diese Home-Assistant-Version lässt das nach dem Anlegen nicht mehr
  ändern; ab Home Assistant 2026.5 geht es hier." (`LockedField`, the pattern of the area named by its
  device). The other kinds: a note, and each formula with its result now, without "Meintest du …?".
- "Neuen Helfer anlegen" has the tile "Template": "Art des Templates" (Sensor, Binärsensor; the formula
  stays when it changes), then the same fields flat. A missing formula is named after a click on
  "Anlegen", like empty options of a selection.
- Deviation from the dummy (v75): "Darstellung" has a card and a heading of its own (Leitstand, 08.12.).

## Schalter als … (switch_as_x)

HA's helper "Schalter als x" (integration `switch_as_x`) shows a `switch.*` as a light, cover, fan, lock,
siren or valve. HomeAce Studio creates and deletes it through HA's own dialog (owner, 09.12., 0.17 P4); it
writes exactly HA's config entry, no marks, no prefixes. HA hides the switch and builds a new entity
(`light.<switch object id>` …) on the switch's device, with its name.

| What | File |
| --- | --- |
| Kinds (HA's six), which may invert (cover, lock, valve) | `core/helpers/switchAs.ts` (shared); `frontend/src/constants/switchAs.ts` adds the icons |
| Read HA's form, build a fresh answer, read the link of a registry entry | `backend/src/helpers/switch-as/switch-as-form.ts` |
| Create (`POST /api/helpers/switch-as`), delete | `backend/src/helpers/switch-as/switch-as.service.ts`, DTO `helpers/dto/switch-as.dto.ts` |
| HA calls (config flow, `DELETE …/entry/{id}`, registry) | `backend/src/helpers/switch-as/ha-switch-as.repository.ts` on the shared `helpers/config-flow/` |
| `entry.switchAs` (`{ switchId, invert }`) on the list's entries | `backend/src/entries/entry.mapper.ts` (`switchAsFlag`) |
| Demo: the dialog, hiding the switch, the wrapper forwarding services and mirroring the switch | `backend/src/demo/fake-ha/switch-as.ts` |
| Section in the switch's "Eigenschaften", the dialog, the helper's "Einstellungen" | `frontend/src/components/helpers/switchAs/` |
| Ask, create, refresh | `frontend/src/composables/actions/useEntityActions.ts` (`askSwitchAs`, `confirmSwitchAs`) |

**Flow.** A switch's details show under "Anzeige in Home Assistant" the card "Als Leuchte, Abdeckung …
anzeigen …" (`SwitchAsSection`); the right-click menu has the same line under "Home Assistant" (it selects the
switch first, like disabling). The dialog (`SwitchAsDialog`, fixed size) offers HA's six kinds as tiles in HA's
words ("Leuchte", "Abdeckung"; owner: we do not translate HA's wording), "Zustand umkehren" (`SwitchToggle`)
only for cover, lock and valve, says what the kind does, and names how many entries use the switch
(`dependencies.current`). References are not changed, like in HA. After creating, the switch's card says
"Erscheint in Home Assistant als Leuchte „…“ (Helfer)" with "Zum Helfer" and "Wieder als Schalter …".
The helper lists as a helper with its kind ("Schalter als Leuchte"); its "Einstellungen" tab (`SwitchAsSettingsView`) shows kind, switch (link,
hidden or not) and invert, read only.

**Undo** = delete the helper ("Wieder als Schalter …", the trash icon, the menu). The delete dialog says
whether the switch shows again (HA unhides it only when it hid it itself, `hidden_by: integration`;
`composables/switchAs/useSwitchAsBack.ts`); afterwards the switch opens.

**Rules (security).**

- Only the switch's entity ID, the kind and invert come from the client, checked by the DTO (pattern
  `switch.<id>`, kind from the six, invert a boolean) and again by the service: the switch must be in HA's
  registry, enabled and not yet wrapped (`SWITCH_AS_ALREADY` names the helper). HA's form is read; a kind it
  does not offer or an invert it does not have is refused. The answer to HA is a fresh object
  (`entity_id`, `target_domain`, `invert` only where allowed), never the client's body.
- The flow ID comes only from HA's answer and is checked; the dialog is always closed when it does not
  finish. One create at a time.
- The new entity ID is read from HA's registry, never guessed. When HA is too slow, the answer is
  `entityId: null` and the folder stays unset (only a log line; the owner chose no hint, 10.12.). A
  template helper instead deletes its entry again and refuses; a "Schalter als …" helper is whole
  without its folder.
- Delete only an entity of platform `switch_as_x` whose `unique_id` is its config entry, and only when that
  entry is one of `switch_as_x`, checked directly before the call; everything else stays
  `HELPER_NOT_DELETABLE`.
- Invert: cover and valve open when the switch is on (inverted: closed); a lock is unlocked when on
  (inverted: locked).
- Not offered (yet): changing kind or invert later (HA's options can change invert), copying.

## Recipe: support a new storage helper type

1. Backend: add the type to `HELPER_TYPE` (`helpers.constants.ts`; `HELPER_TYPES` derives from it), plus checks and mapping in
   `buildHelperPayload`, `helperSettingsOf` and `buildUpdatePayload`. Add tests.
2. Frontend: add it to `HELPER_TYPES`, `HELPER_TYPE_ICON` and `DEFAULT_HELPER_SETTINGS`
   (`constants/helpers.ts`), add it to `DELETABLE_HELPER_DOMAINS` (`constants/entries.ts`), add fields in
   `constants/helperFields.ts` (each with its `section`, a heading under `helperSettings.sections`; a duration
   is `kind: "duration"`, never a text) and checks
   in `helperSettings.ts`, and add texts under `helper.*` / `helperSettings.*` in all five locales.
3. Backend `HELPER_DOMAINS` (`entries/entries.constants.ts`) so it lists as a helper and its state
   changes reach the live updates, and `CHECKED_HELPER_DOMAINS` (`checkup/checkup-analysis.ts`) if unused
   ones should be reported.
4. Demo: `demo/fake-ha/helpers.ts` `helperCommand` handles `<type>/*` generically. Add the
   type's settings attributes (`HELPER_SETTING_ATTRIBUTES`) if it has any.
