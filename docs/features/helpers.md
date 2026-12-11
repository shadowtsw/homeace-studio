# Helpers

HA has two kinds of helpers, and HomeAce Studio treats them differently. Group helpers are config-entry
helpers HomeAce Studio can write too ([below](#group-helpers), UI in [Group helpers in the UI](#group-helpers-in-the-ui)):

| Kind | Domains | Create, settings, copy, delete here | How the backend tells them apart |
| --- | --- | --- | --- |
| **Storage helpers** (HA keeps them in its storage collections) | `input_boolean`, `input_button`, `input_number`, `input_text`, `input_select`, `input_datetime`, `counter`, `timer` | yes | registry `platform` is one of `HELPER_TYPES` |
| **Group helpers** (a config entry of the integration `group`) | the members' kind: `light`, `sensor`, `switch` … (13 kinds) | yes, through HA's own dialogs ([below](#group-helpers)) | registry `platform: group` with a `config_entry_id`, that entry is of `group`, and the entity's `unique_id` is the entry ID |
| **Other config-entry helpers** (template, utility_meter, …) | ordinary domains like `sensor` | no, only list, move, properties ("later" note in the settings tab) | `config_entries/get` of type `helper` (`entry.mapper.ts` `detectKind`) |

## Where what lives

| What | File |
| --- | --- |
| "Neuer Helfer" dialog (type, name, icon, folder, settings) | `frontend/src/components/helpers/NewHelperDialog.vue` |
| Settings fields per type, shared by the dialog and the tab | `frontend/src/components/helpers/HelperSettingsFields.vue` |
| "Einstellungen" tab (first tab of every helper), teleported save footer | `frontend/src/components/helpers/HelperSettingsView.vue` |
| Checks while typing, never stricter than the backend | `frontend/src/utils/helperSettings.ts` (`helperSettingsProblem`, `badOptionIndexes`) |
| Types, icons, form defaults (same as the backend's) | `frontend/src/constants/helpers.ts` |
| Which helpers are deletable / copyable / editable | `frontend/src/utils/entries/entryActions.ts`, `DELETABLE_HELPER_DOMAINS` in `constants/entries.ts` |
| `POST /api/helpers`, `GET/PUT /api/helpers/:id/settings`, `DELETE /api/helpers/:id` | `backend/src/helpers/helpers.controller.ts` |
| Create, delete, settings, copy | `backend/src/helpers/helpers.service.ts` |
| Settings checks and mapping (camelCase UI ↔ HA field names) | `backend/src/helpers/helper-payload/` (`settings.ts` reads and checks, `create-payload.ts` builds, `stored-helper.ts` edits and copies) |
| HA calls (`<type>/create · list · update · delete`, registry) | `backend/src/helpers/repositories/ha-helpers.repository.ts` |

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
own card. `HelperSettingsFields` with `hasSections` groups the fields by their `section`:

| Type | Sections |
| --- | --- |
| Number (`input_number`) | "Wertebereich" (Minimum, Maximum, Schrittweite), "Anzeige" (Einheit, Darstellung) |
| Text (`input_text`) | "Länge" (Mindest-, Höchstlänge), "Eingabe" (Anzeige, Muster) |
| Selection (`input_select`) | "Auswahl" (Optionen) |
| Date/time (`input_datetime`) | "Datum und Uhrzeit" |
| Counter (`counter`) | "Zählen" (Startwert, Schrittweite, Minimum, Maximum), "Verhalten" (Neustart) |
| Timer (`timer`) | "Ablauf" (Dauer, Neustart) |
| On/off, button | no section, only "Keine weiteren Einstellungen nötig." |

Group helpers: "Art der Gruppe" (`GroupSettingsView`), then "Mitglieder" and "Verhalten" (`GroupFields` with
`hasSections`; "Mitglieder verstecken", "Alle Entitäten", a sensor's "Typ" and "Nicht-numerisch ignorieren").
The draft of a new group (`NewGroupView`) has the same sections, with "Identität" (name, folder, kind) first,
since there the kind is a required field next to the name. The "Neuer Helfer" dialog stays flat as before (it
has no "Einstellungen" heading and no outer card): without `hasSections` the section wrappers are
`display: contents`.
Problems (min/max, a circle, left-out members) stay where they were, above or below the sections.

## Rules

- The frontend check (`helperSettings.ts`) shows problems while typing and marks the fields red. It must
  never refuse what the backend accepts. The backend is the authority.
- Timer durations: HA stores `0:05:00`, and the form shows `00:05:00` (`helper-payload/stored-helper.ts`).
- `input_text` max length is capped at HA's own limit.
- Unsaved settings are kept per entry in `draftsStore` (`keepHelper`), so they survive switching tabs
  and entries. The tab reloads HA's settings on entity change and puts the kept draft on top; when HA's
  settings differ from the draft's `base`, the footer says so (`save.remoteChanged`).
- Pitfall: the settings tab (helper and group) is the same component for every entry. A save that answers
  after another entry was opened only drops the saved entry's draft and shows its toast; it never writes
  into the open view (that would show the old entry's settings under the new title, and the next save
  would send them to the wrong entry). The same for a load that fails late.
- **Pitfall: back to a helper while it saves** (0.16.3). The user saves, goes to another entry and back
  while the save runs: the tab's load can be asked before the save ends and answer HA's settings from
  before it, after the save. Shown, the next save writes them over the saved ones. Every settings tab
  (helper, group) and the scene editor load and save through
  `frontend/src/stores/loadOrderStore.ts`: an answer asked before a save of the same entry ended asks
  again (twice at most). HA itself answers the saved settings right away (measured 11.12., 0 old answers
  in about 7,000 reads), so a load asked after the save is fine.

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
| "+ Mitglied" (search over every folder and area, only fitting domains) | `frontend/src/components/helpers/groups/GroupMemberPicker.vue` |
| Fields of a kind ("Mitglieder verstecken", "Alle Entitäten", "Typ", "Nicht-numerisch ignorieren") | `frontend/src/components/helpers/groups/GroupFields.vue` |
| "Art der Gruppe" of a new group | `frontend/src/components/helpers/groups/GroupKindField.vue` |
| Settings tab of a group helper, the refused circle, the copy's note | `frontend/src/components/helpers/groups/GroupSettingsView.vue` |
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

**Dragging.** The members' area lights like a flow's drop areas (dashed, solid under the pointer, a sign
"Loslassen: …"); an entity that cannot join greys the area and the sign says why. The drag data comes from the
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

## Recipe: support a new storage helper type

1. Backend: add the type to `HELPER_TYPE` (`helpers.constants.ts`; `HELPER_TYPES` derives from it), plus checks and mapping in
   `buildHelperPayload`, `helperSettingsOf` and `buildUpdatePayload`. Add tests.
2. Frontend: add it to `HELPER_TYPES`, `HELPER_TYPE_ICON` and `DEFAULT_HELPER_SETTINGS`
   (`constants/helpers.ts`), add it to `DELETABLE_HELPER_DOMAINS` (`constants/entries.ts`), add fields in
   `HelperSettingsFields.vue` (each with its `section`, a heading under `helperSettings.sections`) and checks
   in `helperSettings.ts`, and add texts under `helper.*` / `helperSettings.*` in all five locales.
3. Backend `HELPER_DOMAINS` (`entries/entries.constants.ts`) so it lists as a helper and its state
   changes reach the live updates, and `CHECKED_HELPER_DOMAINS` (`checkup/checkup-analysis.ts`) if unused
   ones should be reported.
4. Demo: `demo/fake-ha/helpers.ts` `helperCommand` handles `<type>/*` generically. Add the
   type's settings attributes (`HELPER_SETTING_ATTRIBUTES`) if it has any.
