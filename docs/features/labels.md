# Labels

Labels are HA's own label registry (`config/label_registry/*`). They apply to all of HA: entities,
devices and areas can carry them, and flows can target them (`target: { label_id: … }`, since HA 2024.4).
HomeAce Studio shows and assigns them on entries and manages the registry itself (create, rename, colour,
icon, delete). The UI sides are in [../ui/detail.md](../ui/detail.md) (properties) and
[../ui/list.md](../ui/list.md) (bulk bar, list chips).

## Model

- A label has `label_id`, `name`, `icon` (`mdi:…` or null) and `color` (an HA colour name such as
  `indigo`, a hex value, or null). **Renaming keeps the `label_id`**, so assignments and flow targets stay.
- HA refuses a second label with the same name, ignoring case. The backend checks this first
  (`requireFreeName` → 409 `LABEL_NAME_TAKEN`), the edit form checks it while typing.
- **Deleting a label removes it everywhere** in HA, also from devices and areas HomeAce Studio does not
  show. A flow that targets it keeps running but switches nothing through that target any more, and HA
  says nothing. That is why deleting first asks `GET /api/labels/:id/usage` and names every use.

## Where what lives

| What | Where |
| --- | --- |
| API (create, update, delete, usage) | `backend/src/labels/labels.controller.ts`, `labels.service.ts` |
| Who uses a label (entries, entities, devices, areas, flows as target) | `backend/src/labels/label-usage.ts` |
| Limits (name length, icon and colour patterns) | `backend/src/labels/labels.constants.ts` |
| At most 50 labels per entry (one with more from HA may lose some, never grow) | `core/labels/limits.ts`, backend `labels/max-labels.ts` (`requireLabelsFit`), frontend `composables/labels/useLabelLimit.ts` (the same rule: a form passes how many the entry has in HA, `labelCountInHa` of `useEntryForm` / `useEntityForm`), the picker's clicks `useLabelPick.ts`, its last line `components/labels/LabelPickerFoot.vue` |
| HA colour names → CSS, free colour for a new label | `frontend/src/utils/labelColors.ts` |
| Calls | `frontend/src/services/labelsService.ts` |
| Busy state, delete in two steps, reload | `frontend/src/stores/labelsStore.ts` |
| Toasts, counts per label, ticking on many entries | `frontend/src/composables/actions/useLabelActions.ts` |
| Picker (search, ticks, create, pencil) | `frontend/src/components/labels/LabelPicker.vue` |
| Edit form inside the picker | `frontend/src/components/labels/LabelEditForm.vue` |
| Delete dialog with the uses | `frontend/src/components/labels/LabelDeleteDialog.vue` |
| Chip | `frontend/src/components/labels/LabelChip.vue` |
| Placement that never covers the field | `frontend/src/composables/panels/useNoCoverPlacement.ts` |

## Two kinds of action

- **Assigning on one entry** belongs to the properties form: ticking changes the draft, "Speichern" of
  the form sends it with the other fields (`PATCH /api/entries/:id`).
- **Everything about the label itself** (create, rename, colour, icon, delete) acts at once in HA. A new
  label from the picker is ticked right away (in the form: in the draft).
- **Bulk bar ("Label"):** a tick acts at once on all ticked entries. When all of them carry the label, it
  is removed from all; otherwise it is added to those without it (`toggleOnEntries`). The picker shows
  "on all" as a tick, "on some" as a dash.
- **At most 50 labels per entry** (0.18.0, owner 27.12.2026): at 50 the picker dims every row that
  would add a label and "anlegen" (`useLabelPick`, `useBlockedReason`); a click shows "Höchstens 50
  Labels pro Eintrag." in place of the footer line, so the picker keeps its size. Taking a label away
  always works, also on one that got more than 50 in HA. In the bulk bar a row is dimmed when one of the
  ticked entries that lacks the label is full (`addBlockedBy`); one entry's picker counts its ticked
  labels by itself, against 50 or, in a form, against as many as the entry has in HA (`labelCountInHa`,
  the backend's rule `labelsFit`): 60 from HA, two taken away, one of them can go back (Session 258). A
  new flow counts against 50. The server checks again (`TOO_MANY_LABELS`).

## Picker placement

The picker is `position: fixed` and must never cover the chips it belongs to (owner's feedback on dummy
v33). `useNoCoverPlacement(field, panel)`:

1. First placement: below the field; else above; else the field's scroll container scrolls it up and the
   picker opens below (shorter if need be).
2. After each tick (chips may wrap into a new row) it checks again. Still clear: it stays still (no
   jumping). Grown into: it stays on its side and gets shorter, down to 200 px, before it flips.
3. While it is open, the page behind does not scroll with wheel or finger (`usePageScrollLock`); only its
   list does, and only as far as it goes, so it does not hand the scroll on to the page at its ends
   (owner's feedback on dummy v34: a mouse slipping off the list moved the page while the picker
   stayed). Every popup works this way since 0.17-Fund 6, see [../ui/layout.md](../ui/layout.md#consistency). The list carries `data-own-scroll`, so the icon search inside it can scroll its grid too.
4. It closes with "Fertig" (owner's wish: beginners look for a button; ticks act at once, so not
   "Schließen"), on Escape, on a window resize, on a click outside and when its field scrolls away
   (scrollbar, keyboard; `useCloseWhenFieldScrolls`). Only the button that opens it (`data-label-toggle`:
   "+ Label", "Label" in the bulk bar) is not "outside"; the whole label row used to be, so a click
   next to the chips did nothing (owner's feedback). Scrolls by a panel itself (step 1, also by the icon
   search inside it) are ignored (`isOwnScroll`, shared by all panels).

## Usage check

`labelUsage(labelId, …)` counts entries (HomeAce's list), entities of the entity registry, devices and
areas with the label, and walks every automation and script config recursively for `label_id`, as a
string or in a list (`namesLabel`). Flows found there are listed by name in the delete dialog.

## Labels in the list

The setting "Labels in der Liste zeigen" (`PREFERENCES.listLabels`, per user) shows small chips under
each name. **Off by default:** the list showed no labels before, so an update changes nothing until the
user turns it on, and a busy HA does not turn the list colourful.

## Pitfalls

- HA's `label_registry/update` takes only the fields that change; `icon: null` and `color: null` clear.
- After every change the store reloads the lookups and the entries, because HA sends
  `label_registry_updated` without the new data.
- The demo (`demo/fake-ha/labels.ts`) supports create, update and delete; the script
  "Everything off" targets the label "lights", so the delete dialog has a flow to warn about.
