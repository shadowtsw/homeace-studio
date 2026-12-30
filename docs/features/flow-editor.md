# Flow editor

The "Ablauf" tab of automations and scripts. It turns HA's stored config into sentence blocks
(Wenn / Und nur wenn / Dann, or just the sequence for scripts) with clickable chips. It edits a draft and
saves the whole config back to HA. No YAML in the UI.

## Where what lives

**Frontend** (`frontend/src/`)

| What | File |
| --- | --- |
| Tab view: mode bar (in a blueprint's flow too: changed in an own one, else read-only with "legt die Blueprint fest"), three sections, the one popover for every editor and menu | `components/flow/FlowView.vue`; one section with its drop sign in `FlowViewSection.vue`, the note of a read-only flow in `FlowReadOnlyBanner.vue`; the popover and its menus in `composables/flow/useFlowPopover.ts`, the lines of a block's ⋮ in `useBlockMenu.ts`, the sections with their drop signs in `composables/flow/useFlowSections.ts`; every change out through `useFlowChanges.ts` (folds and description follow), the dragging (entities, blocks, branches) in `useFlowDragging.ts`, what blocks inject from the flow in `useFlowProvides.ts` (`provideFlowContext`) |
| One block (recursive): icon, title, chips, the quiet line of fields at HA's default, "+ Option", branches, run state | `components/flow/FlowBlock.vue`; a place for own steps of a blueprint in `FlowBlockSlot.vue`, its chips and places in `FlowBlockChips.vue` (what they do: `composables/flow/useBlockChips.ts`), the description in its head in `FlowBlockDescription.vue`, folding in `composables/flow/useBlockFold.ts`; copy, trash and ⋮ at its row in `FlowBlockButtons.vue`; a chip and "+ Option" in `FlowBlockChip.vue` (a formula inside it: `FlowChipFormula.vue`; other attributes go onto the chip, and a blueprint tile shows its duration with it, `FillWindowValue.vue`, 0.17.3), the lines that say why it is only shown and the technical view in `FlowBlockHints.vue`, the run line in `FlowBlockRunNote.vue` |
| The branches of a block: an option's two lists, "+ Option N" / "+ Sonst", the ⋮ at a branch's head, the note of a list without conditions | `components/flow/FlowBlockBranches.vue` (layout), `FlowBranchList.vue` (one list); adding, the menu and removing in `composables/flow/useFlowBranches.ts`, the note in `utils/flow/branchNotes.ts`; the types (`BranchPlace`, `BranchAdd`, `DisplayBranch`) in `types/flowBranches.ts` |
| Popover / bottom sheet (≤ 560 px) for a value or a menu | `components/flow/ChipEditorPopover.vue` (+ `ChoiceList.vue`); the value and what "Übernehmen" sends in `composables/flow/useChipEditorValue.ts`, its parts in `useDurationInput.ts` (fields, before / after), `useValuesInput.ts` (several values) and `useRowsInput.ts` (one below the other), shown by `ValuesEditor.vue` and `RowsEditor.vue`; the placement next to the chip in `composables/panels/useAnchoredPlacement.ts` |
| Entity editor | `components/flow/EntityPicker.vue`, `EntityPickerRow.vue`, `EntityPickerCriteria.vue` (area, label, kind chips); its state in `composables/flow/useEntityPicker.ts`, pure parts in `utils/entities/entityPicker.ts` |
| Add button of a list (with `label` and no `target`: "+ Option N", "+ Sonst") | `components/flow/AddBlockButton.vue` |
| The line where a dragged block would go (flow and a place's own steps) | `components/flow/FlowInsertLine.vue` |
| New automation / script (name + folder) | `components/flow/NewFlowDialog.vue` |
| What FlowView provides to nested blocks | `composables/flow/flowEditing.ts` (`FLOW_EDITING`, `FLOW_RUN_STATES`, `FLOW_FOLDS`); HA's editor page of the entry comes from the tab around it (`FLOW_HA_PAGE`, `EntryFlowTab`) |
| Folding blocks with branches: state per entry, following the user's changes, a run, a shown place and a resting drag open them | `composables/flow/useFlowFolds.ts`, kept in `stores/flowFoldsStore.ts` (preference `flowFolded`; what the app opened, for the view only); a run in `composables/flow/useRunFolds.ts`, a place in `composables/blueprints/useFlowSection.ts`; the one line in `utils/flow/foldSummary.ts`, the marks in `utils/flow/foldMarks.ts` |
| "Rückgängig" after "Löschen" (0.17.1): the message, the part's place while the flow changes on, the folds | `stores/flowUndoStore.ts`; pure parts in `utils/flow/removedPart.ts` (which change removes a part, where it belongs now) and `utils/flow/putBack.ts` (a flow kept as one config), an own blueprint in `utils/blueprints/ownPutBack.ts` |
| A block's description (HA's `alias`) typed in its head | `composables/flow/useBlockDescription.ts`, `components/common/InlineNameInput.vue` (`limit`, `isClearable`); the limit and the backend's check in `core/flow/descriptions.ts` |
| Config → display blocks | `utils/flow/toDisplayFlow/`: `index.ts` (entry), `triggers.ts` (triggers, conditions), `actions.ts` (actions, loops), `wait.ts` (waits and their lists), `blocks.ts` (generic, classic, unknown), `devices.ts` (device blocks), `templateAction.ts` (an action named by a template), `keptParts.ts` (formulas for a whole part, `enabled`, short forms), `optionsPlace.ts` (fields under `options`), `mqtt.ts`, `targetChips.ts`, `fieldChips.ts` (what HA describes), `classicChips.ts` (hand-made blocks), `stateTexts.ts`, `context.ts` |
| Which editor a value gets | `utils/flow/valueEditors.ts` (`editorForSelector`, `classicFieldEditor`) |
| Typed input → HA value | `utils/flow/editValue.ts` |
| Chip texts (durations, entity names, values) | `utils/flow/formatValue.ts` |
| Durations: read as HA does, split for the editor, written back | `utils/flow/duration.ts` |
| Block types to add and their new config | `utils/flow/blockTypes.ts` (`CLASSIC_KINDS`, `blockTypes`, `newBlock`); their lines in the picker, grey ones with the reason, in `composables/flow/useTypePicker.ts` |
| Icons | `utils/flow/blockIcons.ts` |
| Changing the config | `utils/flow/configPath.ts` (`parsePath`, `setAtPath`, `getAtPath`), `utils/flow/flowChanges.ts` (`applyFlowChange`) |
| Red chips for entities the check-up found gone | `utils/flow/markGoneChips.ts` |
| The entity ID after a name that two active entities share (0.17.3) | `utils/flow/toDisplayFlow/sameNames.ts` (`withSameNames`, run by `toDisplayFlow` with `doubleNameIds`), in a formula read as words `utils/flow/markFormulaChips.ts`; drawn by `components/common/SameNameId.vue` in `FlowBlockChip.vue` and `FlowChipFormula.vue`; rows of the picker: `EntityPicker.vue` (`rowProps`) |
| States in HA's words, and the state a typed word stands for | `utils/flow/stateWords.ts`; in components `composables/texts/useStateText.ts`, `useStateWords.ts` |
| What an entity is right now, in lists: word, value with unit, moment ("Heute, 23:28"); an event entity what came and when ("2_short_release · Heute, 23:47", the kind in HA's word where HA has one, finding 11) | `composables/texts/useCurrentStateText.ts` (callers: entity list row, entity details, entity picker, "Abhängigkeiten"; all pass the whole `EntityOption`), `useToday.ts`, `utils/momentText.ts` |
| State suggestions for "to" / "state" fields | `utils/flow/stateSuggestions.ts` |
| What a typed word means (state or attribute), and every state a thing can have | `composables/flow/useTypedMeaning.ts`, `utils/flow/knownStates.ts` |
| The line under the field of a state window: a word that is no state, with "Ersetzen durch …" | `components/flow/StateWordNote.vue` in `ValuesEditor.vue`, `composables/flow/useStateWordNote.ts` |
| A choice among the targets' options (no field), and the value a target does not have (0.18) | `utils/flow/knownOptions.ts`; window: `composables/flow/useKnownOptions.ts`, `ValuesEditor.vue`, `useStateWordNote.ts`; block: `utils/flow/markUnknownOptions.ts` (`composables/flow/useOptionMarks.ts`), frame in `FlowBlockChips.vue`, line in `FlowBlockHints.vue` |
| Attributes by HA's name, and which to choose from | `composables/texts/useAttributeText.ts`, `composables/flow/useAttributeChoices.ts`, `utils/flow/hiddenAttributes.ts` |
| Texts the converter needs | `composables/texts/useFlowTexts.ts` (`flow.titles`, `flow.labels`, `flow.choices` in the locales) |
| Catalog, flow, drafts, save | `stores/editorStore.ts` with its two parts `composables/flow/useFlowDrafts.ts` (unsaved edits, `applyChange`, "Rückgängig", what is edited while saving) and `composables/flow/useFlowAnswers.ts` (which of HA's answers count), `services/editorService.ts`, `services/flowsService.ts` |
| Dropping a plain entity from the list: signs, innermost list, "Wohin genau?", choices | `composables/dragDrop/useFlowEntityDrop.ts` (wired in `FlowView`); what the entity becomes and the new block at the end of its list in `composables/dragDrop/useEntityChoices.ts` (also used by the tile of a blueprint place, `SlotTileChoices`); drag state in `composables/dragDrop/usePlainEntityDrag.ts` |
| Every list an entity can go into (sections, branches) | `utils/flow/dropTargets.ts` (`dropTargets`, `branchesOf`, `nextBlockId`) |
| Moving a block by dragging or "Verschieben nach …" (0.17.0, Fund 14): zone, signs, line, menu; where it lands | `composables/dragDrop/useFlowBlockDrop.ts`, `useFlowDrops.ts` (one drop place with the entity drop), `utils/flow/moveBlock.ts` (`landingOf`) |
| Entity + section → choices and the new block ("Bewegung erkannt", HA's "Einschalten") | `utils/flow/entityBlocks.ts` (`entityFit`) |
| An entity's context menu in the list (the way on a phone) | `composables/useEntityMenu.ts` (the flow part), `composables/contextMenu/useStudioContextMenu.ts`, `components/common/QuickMenu.vue` |
| Types (mirror the backend) | `types/editor.ts` |

**Backend** (`backend/src/editor/`)

| What | File |
| --- | --- |
| `GET /api/editor/catalog`, `GET/PUT /api/editor/flows/:id` | `editor.controller.ts`, `editor.service.ts` |
| `POST /api/flows`, `DELETE /api/flows/:id` | `flows.controller.ts`, `flows.service.ts` |
| HA calls (config, storage key, REST save) | `repositories/ha-editor.repository.ts` |
| HA descriptions + translations → catalog | `catalog.mapper.ts` (`buildCatalog`) |
| Names for the entities a config mentions | `flow-entities.ts` (`collectEntityIds`) |
| HA's words for states, and where those of an entity are | `../ha/state-words.ts` (`toStateWords`, `statePlacesOf`) |
| Script keys from names (`gute_nacht`, `_2` for duplicates) | `flow-key.ts` |
| HA's rejection → `FLOW_INVALID` | `flow-errors.ts` |

## Round trip

```text
GET /api/editor/flows/:id
  → WS automation/config | script/config (the config HA runs)
  → storage key: automation `id` / script registry unique_id
  → editable only if REST /api/config/<kind>/config/<key> has it and that stored config has no
    `use_blueprint` (the WS answer of a blueprint automation is already filled in and never has it)
  → { config, entityNames, statePlaces, isEditable, blueprint }
editorStore.flow ─┐
drafts[entityId] ─┴→ editedFlow → toDisplayFlow({ flow, catalog, texts }) → markGoneChips → FlowView
chip / menu → FlowChange → editorStore.applyChange → applyFlowChange(draft) (HA untouched)
"In HA speichern" → PUT /api/editor/flows/:id { config } → REST POST (HA validates and reloads)
```

- **Display:** `toDisplayFlow` reads the new syntax (`triggers` / `conditions` / `actions`) with a fallback
  to the old one (`trigger`, …). Paths use the key the config really has. Scripts only have `sequence`.
- **Block kinds:** structural actions (delay, if, choose, repeat, parallel / sequence, wait, stop) and classic
  triggers/conditions (state, numeric_state, time, sun, template, …) are hand-made. Everything HA
  describes (new-style triggers like `zone.entered`, every service action) is a **generic block** from the
  catalog: title from HA, target chips, set fields, missing required fields, addable optional fields.
- **Fields at HA's default** (`DisplayBlock.defaults`, `defaultChips`): set to the default, or required and
  not set, because HA takes the default then. They are no part of the sentence (`chips`), so the compare
  view, the runs and read-only flows stay short. While the flow can be edited, `FlowBlock` shows them in a
  quiet line of their own, each to be clicked; a value that differs moves up into the sentence, and back.
  Durations compare by length (`isSameDuration`), since the editor may write another form than HA's
  default has. The behavior ("Auslösen, sobald: Jedes") is left out with a single target
  (`canHaveSeveralTargets`), as in HA's editor. While a field is not set, the editor starts with the
  default (`ChipEdit.fallback`), and "Übernehmen" without a change sets nothing. "+ Option" has the
  optional fields that are not set; required ones are never there.
- **Names in the catalog** (`buildCatalog`): HA's translation in the UI language first, then the
  `name` / `description` that `get_services` sends (English, or a script's own alias and field names:
  each script is its own action `script.<key>` without a translation), then the key. Without that
  middle step, "Aktion hinzufügen" listed scripts as `script.<key>`. The options of a select field get
  HA's words as well (`withOptionTexts`, category "selector"): `{ value, label }` instead of the bare value.
- **States in HA's words** ("Unter dem Horizont" for `below_horizon`), everywhere a state is shown: flow,
  editor, drop menu, runs, version compare, lists, picker, properties. The config always keeps HA's state.
  The catalog has the words of the language (`states`), and every entity says where its own are
  (`statePlaces`): at its integration, then at its device class, then at its domain, the order HA's UI looks
  in. Without the entity (an old version names one that is gone) the words of its domain are left.
  Several entities that call a state differently get both words ("Erkannt / Ein"), where HA shows the
  first one's. `unavailable` and `unknown` have words of our own, since HA does not hand out its; so do
  on and off while there are no words at all. With `attribute` the value is one of the attribute, which
  has words of its own ("Auto hoch"). In the flow numbers and times stay as they are stored, because that
  is what HA compares; only what an entity is right now reads "21,3 °C" or "Heute, 23:28"
  (`useCurrentStateText`).
- **Units of a field** (`unit_of_measurement` of a number selector) show beside the value and in its
  input. A unit of time HA or a blueprint names in words ("seconds" at `light.turn_on` → `transition`,
  "minutes", "h") is written in the app's short words (`flow.units`: "30 s"), by `shownUnit` in
  `utils/timeUnit.ts`: flow chips, the chip editor, the blueprint fill tiles and the conditional
  dialog. Every other unit stays as named ("°C", "%", "Tage"); "m" stays too (metres). Durations of a
  duration selector, the run history, batteries and schedule blocks already use these words; inputs
  in HA's form ("00:05:00" of a timer) and an entity's own unit stay as HA has them.
- **Attributes** are shown by HA's name ("Lüftermodus" for `fan_mode`), found where the words for states
  are. The eight every entity can have ("Symbol", "Geräteklasse" …) HA's own UI names, so they are in our
  locales; a name nobody has is made of the attribute as HA does it ("Next rising"). They are chosen from
  those the entities have right now (`GET /api/entities/attributes`), without those HA's editor leaves out.
- **Same name twice (0.17.3):** when two active entities have the same full name, a chip that names one of
  them shows its entity ID small and grey after the name, also without "Technische Details"; in an entity
  list each such name gets its own. `toDisplayFlow` takes `doubleNameIds` (`lookupsStore`, every caller
  passes it: the flow view, a recipe's flow and the own steps of its places through
  `useFlowDisplayOptions`) and marks the chips in one pass at the end (`withSameNames`): every chip whose
  editor picks entities by name (an entity, the value of an entity as a limit, a helper as a time, a field
  of an action with an entity selector) gets `sameNameId`, a list `itemIds` beside `items` (null where a
  name stands alone). **The ID never goes into `text`:** folded lines, the sentences of "Ausgelöst durch"
  and the ID a trigger is given read the text, and would change with it. Without double names no chip has
  these fields and the flow is the same as before. A formula read as words ("Wert von …") gets the ID in
  `FormulaLook.sameNameId`. Not covered: a device block (the name is part of HA's sentence in the title),
  a field with several entities shown as one text, `target.exclude`, and a place of a blueprint ingredient
  (it shows the tile's text). The entity picker shows the ID in the second line of such rows
  ([../ui/layout.md](../ui/layout.md#consistency), "Same name twice"). The picker labels an entity that is
  alone on its device by the device (`rowLabel`), so such a row can carry the ID although its label there
  looks unique: what counts is the full name, and the ID ties the row to the chip (click case 174).
- **Targets:** entities and areas are editable chips, devices, floors (`floor_id`) and labels
  (`label_id`) show by name only, and `target.exclude` (what HA leaves out, same keys as the target)
  is one read-only chip "ohne …". Floor and label names come from `lookupsStore` as `TargetNames`
  (fourth argument of `toDisplayFlow`). A target counts as set when any of these keys is there;
  otherwise the orange "missing" chip asks for an entity.
- **Unknown blocks:** anything else becomes `isUnknown` with its raw config. It is shown and saved
  unchanged. This is a core promise of the editor (docs/decisions.md). Never drop or rewrite what you don't
  understand.
- **Chips carry their place:** `edit.path` is the exact config path (`["actions", 2, "data", "brightness"]`).
  An edit is `{ type: "set", path, value }`, and `undefined` removes the key. `setAtPath` copies only the
  changed branch and keeps key order and untouched objects.
- **Block positions:** every block knows `position = { listPath, index, count }`. Move, duplicate, remove
  and toggle work on that list; moving into another list (`moveTo`) see "Moving blocks".
- **Short forms of groups:** `and: […]`, `or: […]`, `not: […]` and a list as the `condition` (it means "and") are
  the same as `condition: or` with its `conditions` (`groupOf` in `toDisplayFlow/triggers.ts`). They are read and
  changed where they are, so the notation stays. What HA takes as neither (two at once) stays unknown. Among the
  actions HA also takes a template as the kind: `condition: "{{ … }}"`. In a run HA names the conditions of all of
  them `conditions` (`tracePathOf`). Checked with 2025.8.0, 2026.11.3 and 2026.12.0b3.
- **Conversation response:** a template, or `null`, which clears the response. `null` is a value there, not a
  missing one (`NULL_FIELDS` in `classicChips.ts`), and reads "leer". A new one starts empty, as in HA's editor.
- **Tag, sentence, notification, zone, calendar, geolocation** are hand-made triggers in HA's own words (read
  from its frontend, not from the WebSocket, so they are in our locales). Some fields and choices are called
  differently in one kind of block: `labels.calendar_event`, `choices.calendar_start` stand before `labels.event`,
  `choices.start`. What happens (enter, leave, start, end) is always in the sentence, also while HA takes its
  default (`ASSUMED`). An offset of zero stays in the quiet line. Like HA's own menu, "+ Auslöser" leaves zone and
  calendar out where HA has its newer triggers (`SUCCESSORS`).
- **HA's threshold (selector `numeric_threshold`) has no editor yet** (0.17.0, G7).
  In HA 2026.12.2 it is the required field `threshold` of 52 triggers and 29 conditions ("Temperatur überschreitet
  Schwelle"), with `above` / `below` / `between` / `outside` / `any` and a number or an entity as limit. A text field would
  write something HA refuses, so:
  - "+ Auslöser" and "+ Bedingung" show such a type grey with "Die Schwelle stellst du in Home Assistant ein."
    (`BlockType.lock`, set by `needsThreshold`: required and without a default). Dragging an entity never offers one, since
    `entityFit` only knows hand-made blocks, `event.received` and fixed actions.
  - In a flow from HA the threshold reads in words ("über 20 °C", `utils/flow/threshold.ts`) and is only shown
    (`BlockChip.lock`); under the block stand the same reason and "In HA bearbeiten" (`EntryHaLink`). A missing one is
    the orange chip with the same lines. Everything else of the block can be changed as usual. An optional
    threshold is not offered under "+ Option".
  - In an own blueprint both places say "Die Schwelle lässt sich hier noch nicht ändern." and there is no link: HA has
    no editor for a blueprint's flow (`fieldLockText` in `useKeptTexts.ts`).
  - The editor takes the place of the lock: `editorOf` in `toDisplayFlow/fieldChips.ts`, then `needsThreshold` and
    `FieldLock` go.
- **Fields under `options`:** newer HA takes the fields of some hand-made kinds beside the kind or under `options`.
  Measured with 2026.12.2 (saved and fired): the triggers `state`, `zone` and `sun`, the conditions `zone` and `sun`; the
  condition `state` is refused there, and 2025.8.0 refuses all of them. They are read and changed where they are
  (`placeOfFields` in `toDisplayFlow/optionsPlace.ts`). Mixed HA refuses them, they stay unknown; so does "Ausgelöst durch"
  with its IDs under `options`, since the choice of triggers works beside the kind. Who reads a block's `raw` uses
  `fieldsOf`.
- **Tags** show by name (`GET /api/tags`) and are picked from those there are; an ID can be typed. The devices of a
  tag trigger are only shown. **Sentences** are typed one below the other, and not applied with punctuation
  (`sentence.ts`, HA's rules): only what every supported HA refuses counts, the rest HA says on saving. Braces in a
  sentence are a list of words, no template.
- **Data and context of an event trigger** (`event_data`, `context`) narrow it and have no editor yet
  (planned for 0.19): each is a chip without one (`toDisplayFlow/eventChips.ts`), every level and key in
  words. A chip over 120 characters is cut and shows the whole text on hover (`isCut`); a formula among the
  values does not turn such a chip into the one line of a formula chip. A blueprint names
  its ingredients inside the text (`isSentence`). Nothing edits them, so a change of the event type, a
  description or switching the block off keeps both.
- **A list of triggers** (`{ triggers: […] }`, also in a wait) is a block with a branch. HA takes it only with this
  one key and not inside another one: with an alias, an ID or `enabled` the whole automation would be refused. So its
  menu has no "Deaktivieren" (`isAlwaysOn`), and what HA refuses stays unknown. HA's own menu does not add one, ours
  neither. HA counts all triggers through, those in a list one after the other (`flatTriggers`): runs and "Ausgelöst
  durch" go by that.
- **Device blocks** (`trigger: device`, old `platform: device`; `condition: device`; a step with `device_id`) are read-only
  (`readOnly: "device"`, `toDisplayFlow/devices.ts`): HA's sentence with the entity's name, as HA's own editor builds it,
  the device by name, then the integration's fields with HA's names (a list or object short, e.g. "actions (2)"; the
  technical view shows the whole block). A step counts as a device action exactly as HA tells: by `device_id`,
  unless `delay`, `wait_template`, `condition`, `and`, `or`, `not` or `event` is in it (HA's `ACTIONS_MAP`);
  it needs a `domain` too, else it stays what it was. The words come per integration and language from
  `GET /api/editor/device-words` (`editorStore.loadDeviceWords`); without them the title is HA's word for "Gerät"
  and the kind follows as text. Newer HA names the entity by its registry ID, older by its entity ID; the flow's
  `deviceNames` and `deviceEntities` resolve both and say what HA no longer has: that chip is red. Moving,
  duplicating, disabling and deleting work as for every block; "+ Auslöser / Bedingung / Aktion" does not offer them.
  Where the flow can be changed, the block says in one line that it is changed in HA, and a trigger whose ID is given
  here adds „Nur die ID vergibst du hier.“ (`utils/flow/deviceHint.ts`; not in "Warten bis", nor for conditions and
  actions). Checked with 2025.8.0, 2026.11.3 and 2026.12.0b6.
- **Repeat „solange“ / „bis“** (`while`, `until`): its conditions are a branch before the sequence, as in HA's editor, with
  adding and dropping like the „Wenn“ of an if. HA takes a list, a single condition or a template there; each stays as it is
  written (index 0 of a single item is the item itself). In a run HA files them under `repeat/while/0`.
- **The lists of a wait** (`on_complete`, `on_timeout`, HA 2027.1; at "Warten bis" and at a wait for a template): branches
  "Eingetreten" and "Zeit abgelaufen" after "bis", in this order (`WAIT_BRANCHES` in `core/flow/waitBranches.ts`,
  `toDisplayFlow/wait.ts`), edited like the "Dann" of an if. Only a list the config has is shown, an empty one too; a missing
  one is not offered, since HA before 2027.1 refuses the key. Emptying a list keeps the key, as with "Dann". HA refuses
  either list, an empty one too, without a `timeout` or with `continue_on_timeout: false`; nothing is locked here, saving
  shows HA's (English) reason. A new place that looks into blocks has to know both keys.
- **Repeat „für jedes“** (`for_each`): texts and numbers are typed one below the other (rows); a number stays a number
  (`listValue`), a list stays a list, also with one item. A template is edited as one. Anything else is only shown, in words: a list with
  yes or no, lists or objects in it, a single value (rows would write it back as a list) (`formatReadable`: "eins, (name: drei, wert: 3), … (2)"), never as raw text.
- **Durations with templates in their parts** (`delay: { minutes: "{{ x }}" }`, the `timeout` of a wait): read part by part as
  written ("{{ x }} min 30 s", `formatDuration`), only shown; HA adds them up only when the flow runs. A template of the whole
  duration (`delay: "{{ x }}"`) and a plain one stay editable. An empty part (`minutes: null`) reads "– min", never "null"
  (0.17.3, Fund 89); in an own blueprint that waits for the part, the part is left out and its orange field stands beside it,
  or, while the part is an ingredient, its chip (Fund 91: "Warten 1 h [Lange Minuten]")
  ([blueprints.md](blueprints.md), "Places HomeAce makes no ingredient of").
- **An action named by a template** (`action: "{{ notify_service }}"`, also `service`, `service_template`) reads as HA's
  "Aktion ausführen" with the template, then its target and data (`readOnly: "templateAction"`, `toDisplayFlow/templateAction.ts`):
  which action it is, and so which fields it takes, is known only when it runs. It is recognized before the plain name, since a
  template may contain a dot; a device action still comes first (HA's order).
- **Lists and objects as values** (the `variables` of a script call, options, answers, `metadata`): read in words, never as raw
  text (`formatReadable` in `formatValue`): an object as "key: value", a list as an enumeration, one level further in brackets,
  deeper ones shortened to how many there are ("… (3)"), empty ones as "–"; templates as written. Only shown; device blocks use
  the same words.
- **Single item vs. list:** HA allows `triggers: {…}` instead of a list. Index 0 then means the item
  itself, and the item becomes a real list once its length changes.
- **Disabling** sets `enabled: false` and enabling removes the key. `enabled` is read as HA reads it
  (`enabledStateOf`: "no", "off", 0 … are off too).
- **No click replaces what the flow does not show** (0.17.0, G3). HA takes more forms than the editor has
  values for; each is shown, and what a click would have to rewrite stands grey with its reason:

  | In the config | Shown as | Not possible, and where it says why |
  | --- | --- | --- |
  | a whole `target`, `data`, `data_template` or `options` as one formula (or one ingredient of a blueprint) | chip "Ziel" / "Daten" / "Optionen" with the formula (`BlockChip.whole`) | the values of that part: nothing of it is asked for or offered, since it may be in the formula, and one line under the block says so (`toDisplayFlow/keptParts.ts`). HA's own value the sentence names for such a part (the event of a zone) has no editor either. The other parts stay as they are: the text of a message to `{{ ziele }}` can be changed. `data` and `data_template` at once are both shown. Only when nothing is left to change, the block is `readOnly: "wholePart"` ("Nur lesen: …") |
  | `enabled` as a formula or an ingredient | "Aktiv, wenn …" in the quiet line (`DisplayBlock.enabledChip`), also where the flow is only read, in the version compare and as a place of the recipe | "Deaktivieren", grey in the ⋮ |
  | an item of a list that is no mapping: a template condition as plain text, a list of steps as a branch of "Gleichzeitig" | the template as its chip; a list in a list is an unknown block | "Deaktivieren" and "Beschreibung", grey in the ⋮ (`isShortForm`): the item has no room for them, and HomeAce does not rewrite it into the long form |

  The reasons for the menu are in `utils/flow/lockedParts.ts`, their words in `useKeptTexts.ts` (`flow.kept`);
  in an own blueprint they do not send to Home Assistant, which has no editor for it. Behind the menu,
  `setAtPath` and `toggledItem` leave such a value alone as well: a path that would have to go through a
  text or a list in a list changes nothing, and a block moved into such a place stays where it was
  (`movedTo`). Moving, duplicating and deleting take the item as a whole. The rule has its own test, which
  clicks everything on every such block: `hiddenParts.spec.ts`. A new form HA takes belongs in there.

## Drafts and saving

- `drafts[entityId] = { base, value }` (`utils/drafts.ts`, the same shape in every store with unsaved
  edits). `base` is the config the edits started from. Edits survive
  switching entries. The list shows a dot for every `unsavedIds` entry, and the tab asks before closing
  (`beforeunload`).
- Deleting an entry drops its drafts in every store (flow, helper, scene, group; `confirmDelete` in
  `useEntryActions`): otherwise the tab would keep asking about edits that have nowhere to go. Every way
  that drops or moves an entry's drafts goes through `composables/studio/useEntryDrafts.ts`, which knows
  all the stores (`drop`, `move`, `copy`, `hasUnsaved`).
- **"Duplizieren" with unsaved edits asks** (0.17.3, owner 22.12., Frage 1; before, the copy came from
  what HA has and the edits stayed behind without a word): „Abbrechen · Ohne Änderungen · Mit
  Änderungen“ (`DuplicateDialog`, `useDuplicateEntry`). "Mit Änderungen" copies the drafts of every
  store to the copy right after HA made it and before it opens (`useEntryDrafts.copy`, `copyIn`); the
  original keeps its own, nothing is saved in HA. A flow's copy takes the copy's `id` and `alias` from
  HA (read once, `editorStore.copyDraft`) into `base` and value; a group's copy leaves out the members
  HA does not have, as its copy in HA does, and no members to show again; "Rückgängig" of a deleted
  block stays with the original. Can the copy not be read, it opens without the edits and the toast
  says so (`toast.duplicatedEditsFailed`).
- **"Entity-ID ändern" moves the drafts** (0.17.3, Fund 106; before, they stayed under the old ID and the
  new ID opened with what HA had, the edits lost from sight): `confirmRenameId` moves them to the new ID
  in every store right after HA answered (`useEntryDrafts.move`). They stay unsaved, nothing is saved in
  HA. "Rückgängig" of a deleted block ends with it (it would put the block back under the old ID).
  With "Verweise" other flows' drafts get the new ID too, in `base` and value (Frage 3,
  `useEntryDrafts.renameId`, `renameIdIn`; see [entry-actions.md](entry-actions.md#behavior)).
  The same when the request failed but HA had renamed (`useFailedRenames`, see
  [detail.md](../ui/detail.md#when-the-open-entry-is-gone-0170)): the drafts are never dropped
  while the entry lives on under its new ID.
- **Renaming keeps the drafts** (0.17.3, Fund 104): HomeAce writes the new name as the flow's `alias`;
  the draft takes it as its `base` and, unless the user changed the alias in it, as its value
  (`editorStore.renamed`), so the footer does not call it a change in HA and a save does not write
  the old name back. The open flow reads HA again quietly.
- Editing back to the original removes the draft (`keepIn`), except while it is being saved.
- **What is edited while saving stays** (0.17.1, review finding 2; before, it was thrown away without a
  word). `sendDraft` (`utils/drafts.ts`) marks the draft at the start of every save and remembers what was
  sent. Nothing edited since: the draft goes, as always. Edited on: the draft stays with the newer edits,
  what HA saved becomes its `base`, so dot and save footer stay, no footer note, and the next save sends
  only against the saved version. Changed back to the old state while saving is an edit too: HA has the
  new one by now. A refused save leaves everything as it is. The page is never locked for it. One way for
  all: flows (`useFlowDrafts.send`), a blueprint flow's values, helper, template and group settings,
  scenes (`send…` in `draftsStore`, `sendEdit` in `groupDraftsStore`). A new editor that saves uses it.
  HA writes a flow in its own order and spelling: back at exactly what was sent (`asSent`), nothing is
  left to save either. An own blueprint does the same with `settleOwn`
  ([blueprints.md](blueprints.md), "Editing an own blueprint"). Tests: `editorStoreEditWhileSaving.spec.ts`,
  `BlueprintValuesSaving.spec.ts`, `ownBlueprintEditWhileSaving.spec.ts` and "edited on while saving" in
  the specs of the forms; click case 116 (internals).
- Live updates refresh `flow` quietly (`refreshFlow`). If HA's config no longer equals `base`,
  `hasRemoteChange` shows a note in the save footer. Saving then overwrites the version the footer showed.
  No note when HA holds exactly what the edits would save (0.17.3): that is the own save whose answer was
  lost, read again once HA is back; the edits stay, the next save sends the old `base` and goes through.
  Both comparisons leave the order of the keys out, like the server's (`isSameConfig` in `utils/drafts.ts`):
  HA writes a flow's head in its own order, so a first description or first condition comes back at another
  place than the edits have it.
- **A popover open while HA changes the flow** (0.17.3, Fund 69): without a draft the refresh replaces the
  blocks under an open value window or menu, and its change goes to a place (a path), not to a block: a
  block put in front in HA would move another one there. So "Übernehmen", a pick in a menu (the ⋮ of a
  block, "+ Aktion", "Wohin genau?", "Verschieben nach …") and "alle im Bereich" first compare the blocks
  with those the popover opened on (`useChangedInHa`, `utils/flow/flowSignature.ts`: every block's raw
  config, keys in order, so HA's own order of keys is no change). Changed: nothing is written, the popover
  closes, the message says „Nicht übernommen: Der Ablauf wurde inzwischen in Home Assistant geändert. Öffne
  die Stelle noch einmal.“ Better nothing than the wrong block, like what is changed while saving stays
  (Fund 57). Not for a recipe's flow (`isRecipe`: an own blueprint's draft changes only by the page) nor a
  place's lane. Copy and trash at the row act at once and need no check. Test
  `useFlowPopoverChangedInHa.spec.ts`.
- **Pitfall: late answers after saving** (fixed in 0.16.3). A reload sent before a save can answer after
  it, and the own live message after a save starts a reload while HA still answers the old config. Shown,
  either one puts the old flow back in the editor, and the next save writes it over the newer one. So
  `loadFlow` and `refreshFlow` (`composables/flow/useOpenFlow.ts`) number every request (`useFlowAnswers`, `ask`); per flow an answer only counts when it
  was asked after the newest one shown and after the last save (`newest`, `newestAt`). Right after a save
  HA's old config shows as the saved one until HA answers the saved config or another one, at most 30 s
  (`SAVE_LOADING_WINDOW_MS`). That is kept per flow (0.18; before, saving a second flow made the first one show
  its old state again) and for several saves of one flow in a row (`SaveChain`), for at most 20 flows; a new
  entity ID takes it along (`move`). After the 30 s `forgetLater` forgets the saves and reads the open flow
  once more, so a change in HA back to exactly the config before the save, made before HA ever
  answered the saved one, shows then, with the footer note if there are edits (0.17.0). Unit test
  `editorStoreRace.spec.ts`, click case `Werkzeuge/flow-probe/54-speichern-wettlauf.mjs` (internals, in pruefen).
- **Save guard (0.17.0):** saving sends `base` along (after the footer's note: `flow.config`, the version it
  showed). When HA's config is no longer `base`, the backend writes nothing and answers
  `409 FLOW_CHANGED_IN_HA`; the store reloads the flow, keeps the draft, `save()` returns `false` and the
  footer shows `save.remoteChanged` instead of a toast. So saving never overwrites a version the editor did
  not show: HA's own editor, a second tab, or an older version a late answer put into the editor in a way
  the 0.16.3 numbering does not catch. A refusal also ends the 30 s in which HA's old config shows as the saved one
  (`forget`, 0.18): the server has seen HA past the save, so set back in HA right after it is shown and named; before,
  the save did nothing and said nothing. When HA cannot be read just then, the refusal itself is the message, and also
  when HA changes once more while the footer's note stands already (0.18; the forms alike, `useSaveRefusal`). After every
  refusal HA's list is read first: another entry may have the entity ID by now, and then its version is never shown as a
  change of this one; the edits go to their entry, and the message names it. Where both have the same config `base`
  would not see it, so every save also says HA's own ID of the entry it means (`services/registryIds.ts`,
  [api.md](../api.md) → "Who is who"): a page that was asleep never writes into the other one. That refusal has a sentence
  of its own (`ENTRY_HANDED_ON`: "… gehört … inzwischen einem anderen Eintrag. Nichts gespeichert."), since saving again
  would not overwrite anything; HA's config is never read then, also when the list does not come. HA already holding exactly what is sent is no such change (0.17.3):
  after "Home Assistant war kurz nicht erreichbar … Bitte noch einmal speichern." the save had reached HA
  and only the answer was lost, so the second click saves instead of claiming a change by someone else
  ([api.md](../api.md), `refuseIfChangedInHa`). The footer follows the same rule when the page read the
  flow again before that click (`hasRemoteChange` in `useFlowDrafts`, test `editorStoreSaveGuard.spec.ts`).
  Scenes, helpers, groups and template helpers need no such rule: their footer goes when HA holds what
  the edits say (their "unsaved" is the difference to HA). The values of a blueprint keep the old rule
  (`useValuesSave`; there only the server lets the second save through).
- HA hands out the old config for a moment after a save. The backend remembers its own recent saves per
  flow (`backend/src/editor/own-saves.ts`): a differing HA config is no change by others when `base` is
  HomeAce's last save and HA shows one of its saves of the last 30 s or the config before that chain
  (quick saves one after another, three in a row too). Once HA has shown one of its saves (`noteShown` in
  `getFlow` and `saveFlow`), HA never goes back behind it: everything older stops counting, so set back to
  the config before the chain or to an earlier own save is a change by others (0.17.0). Order of keys does
  not count (`sameConfig`). Kept
  in memory, at most 8 saves per flow and 200 flows. A save without `base` overwrites, as before.
- **Pitfall: HA writes a saved flow in its own spelling** (0.17.0). A flow in the old spelling (`trigger`,
  `condition`, `action`) is in HA's file with today's keys (`triggers`, …) when the POST answers (measured
  11.12.: 5 of 5, script `blueprint-probe/s27-normalform-messung.mjs` in internals). Remembering or
  answering what was sent made the next save a "change in HA": a false footer note and 409. So `saveFlow`
  reads the stored config right after the POST (`loadStoredConfig`), remembers it as the own save and
  answers it; the editor shows HA's spelling after saving (only visible in YAML and technical details).
  Reading back failing answers what was sent. Click case: probe 30 part D.
- **Pitfall: HA does not take over a save that only moves keys** (measured 23.12. on HA 2026.12.3 and
  2025.8.0, script `flow-probe/s175-reihenfolge-messung.mjs` in internals). HA itself changes the order of
  keys only in the head, and only when it saves: an automation and a scene come back as `alias`,
  `description`, `triggers`, `conditions`, `actions` (scene: `name`, `entities`) and then the rest as sent; a
  script's head and everything below a head (`variables`, `trigger_variables`, `fields`, the keys of a
  trigger, a condition or an action) stay as sent, through the file, a reload and a restart. But HA sets a
  saved flow up again only when its config differs, and for that the order of keys does not count: after a
  save that only swaps two `variables` (or two `fields`, or two keys inside one action) the file has the new
  order at once, while the running config (WS `automation/config` and `script/config`, what `getFlow` and
  the save guard read) keeps the old one, also after `automation.reload`, until HA restarts or a save
  changes a value as well. Two things follow. Such a change by someone else shows neither in the footer nor
  to the guard, and the next save from here writes the old order back (open, Session 175). And the two
  comparisons must not simply count the order of keys: the answer of a save comes from the file
  (`written`), what is read later is the running config, so an own save that only moved a key (a value
  removed and added again) would look like a change by others once the 30 s of `own-saves.ts` are over.
- Scenes and the settings tabs of helpers (group, template, others) have the same guard since 0.17.0
  (scenes.md, helpers.md). Without it: changing a blueprint automation's values (it overwrites, with the
  footer note only when a quiet reload noticed the change).
- **Pitfall: opening an entry while another one loads or saves.** Only the flow opened last counts
  (`wantedId`, cleared by `clearFlow`): a load of an entry the user has left changes nothing, also not
  its error or `isFlowLoading`. Saving A, going to B and back to A while the save runs asks A's load
  before the save ends; `newest` drops that answer, and since the save did not show A (B was open),
  `loadFlow` asks once more (two tries at most) instead of leaving A's details empty. Answered before the
  save ends, A shows with its draft, and the end of the save puts the saved version under it: the flow
  lives in the store, not in the view, so the gap of the forms (`loadOrderStore`, 0.17.1) is none here.
  The flow the user left goes out of the store the moment the next one is asked for (in its place comes what is
  remembered of the next one, [detail-cache.md](detail-cache.md)): kept until the answer,
  its unsaved edits stood under the next entry's name, and "Verwerfen" there threw them away.
- A flow that is disabled in HA and in no file HomeAce can read (a package, another YAML file) is
  not gone either (0.17.3, Fund 116): `404 FLOW_DISABLED_ELSEWHERE` sets `isFlowDisabledElsewhere`,
  and the tab says in the place of "gone" what is and what helps (`flow.disabledElsewhere`: "…
  Aktiviere ihn, dann steht sein Ablauf hier, nur zum Lesen."). Once enabled it reads like every
  flow from a package ("Nur lesen: …").
- A flow HA no longer finds (`404 FLOW_GONE`: deleted, or HA is reloading its automations) is no error:
  `refreshFlow` says nothing (the list shows that it went), opening it sets `isFlowGone` and the flow tab
  says kindly that the entry is gone (`flow.gone`). **A flow disabled in HA is not gone** (0.17.3, Fund
  109): HA does not set it up and so does not hand it out, the backend reads it from its file
  ([api.md](../api.md#get-apieditorflowsentityid)). The tab shows and saves it like an active one; a draft
  comes back after a reload of the page. On a real HA before 0.17.3 the tab said "gibt es in Home Assistant
  nicht mehr" for every disabled automation and script (click case 157).
- Saving forces the automation's `id` to the storage key (the id ties config and entity). The backend
  returns the saved config instead of reading it back, because HA reloads in the background.
- **Numbers beyond 2^53** (a long ID without quotes) are already rounded when JavaScript reads the
  JSON. `hasUnsafeInteger` (`backend/src/common/utils/unsafe-integer.ts`) finds them, such a flow is
  read-only (`hasUnsafeNumber`, own note), a rename lists it as "by hand", and `HaRestService.post`
  refuses every write that would contain one. `1.0` → `1` and a YAML date → text still happen on saving.
- **Read-only:** flows from packages or other YAML, and blueprint automations and scripts, get
  `isEditable: false`. Chips are plain text, and menus and add buttons are hidden. A blueprint flow is
  recognised by `use_blueprint` in its **stored** config (REST), because HA's `automation/config` answer
  is the filled-in flow; `blueprint` carries its path and the note names it. Saving one is refused
  (`FLOW_NOT_EDITABLE`), since writing the filled-in flow would cut the link to the blueprint (until
  0.15.1 that happened). Deleting, duplicating and renaming references stay allowed: they keep
  `use_blueprint`, and the trash brings it back with it.

## Options and „Sonst“ (0.17.0, Funde 39 and 40)

- **Adding:** "Auswählen" has "+ Option N" (numbered, so it is not the field chip "+ Option") and "+ Sonst"
  while it has no `default`; "Wenn / Dann" has "+ Sonst" while it has no `else`. Dashed buttons like
  "+ Aktion", after the options and before "Sonst" as in HA's editor (`DisplayBlock.branchAdds`,
  `FlowBlockBranches`). A new option is `{ conditions: [], sequence: [] }` at the end (`insert`), "Sonst"
  is `default: []` / `else: []` (`set`); the new branch flashes (`data-branch-new`).
- **The ⋮ at a branch's head** (`DisplayBranch.place`, only an option and "Sonst"; "Wenn" and "Dann"
  have none): an option has "Nach oben" / "Nach unten" / "Duplizieren" / "Löschen", "Sonst" only
  "Löschen" (`move`, `duplicate`, `remove` on the `choose` list; "Sonst" is `set` to `undefined`, which
  takes the key out). No "Umbenennen" or "Notiz" like HA (owner 18.12.: later, as "Beschreibung").
- **Löschen like a block's:** no question; its second line says beforehand what goes ("Mit 6 Bausteinen
  darin.", in an own blueprint also the ingredients, `removeNote` with the branch's path); the message
  "„Option 2“ gelöscht" brings it back ([Copy and delete at the row](#copy-and-delete-at-the-row)). After "Sonst"
  went, "+ Sonst" is offered again. A branch has no buttons of its own at the row, only its ⋮: the
  owner's rule of 19.12. was measured for blocks.
- **The last option stays:** its "Löschen" is grey with the reason ("Eine Option bleibt: …", like the
  helper's dropdown). The whole block goes through its own ⋮.
- **No condition is met (HA):** HA takes an empty list of conditions as true. An option without one is
  always taken, so the options after it and "Sonst" never run; a Wenn without one always runs "Dann".
  The empty list says so instead of being blank (`alwaysNoteOf`, `data-branch-always`), in the warning
  colour when something after it never runs. A new option or Wenn shows it until its first condition.
- **HA takes every empty list** (lab 18.12.2026 against HA 2026.12.2 and 2025.8.0, the same in both:
  saved through HA's config API, the automation on, a run traced): `choose: []` runs only "Sonst", or
  nothing without one; a new option `{ conditions: [], sequence: [] }` is taken and does nothing;
  `default: []` and `else: []` do nothing; `if: []` runs "Dann" and never "Sonst"; `then: []` runs
  nothing. So the buttons may write the empty lists as HA's editor does, and a moved last condition
  may leave `if: []`.
- **Everywhere the flow editor runs:** automations, scripts (only `sequence`), the flow of an own
  blueprint (E2; `followSet` lets the missing fixed values of a removed "Sonst" go along, an option goes
  through `followPlaces`) and the steps of a place (`SlotLane`; the steps carry the place's prefix in
  their ids already, so the flash finds the new option by `block.id`). Read-only flows and folded
  blocks show no buttons and no ⋮.
- **Empty loops and groups (Session 101, review of Session 100):** the same kind of word in the empty
  list (`emptyListNoteOf` in `utils/flow/branchNotes.ts`), for lists HA takes in an unexpected way.
  "Wiederholen solange" without a condition: warning colour, "Keine Bedingung: Home Assistant
  wiederholt 10.000-mal und bricht den Durchlauf dann ab." (HA stops such a loop after 10,000 rounds and
  ends the whole run, the steps after the loop never run: `REPEAT_TERMINATE_ITERATIONS`, `_AbortScript` in
  HA 2026.12.3; saving stays possible; the same sentence on a blueprint tile, 0.17.3, owner 22.12.).
  "Wiederholen bis" without one runs once and says nothing. An empty "Eines davon" is never met
  (warning colour: what depends on it never runs); an empty "Alle davon" / "Keines davon" counts as
  met (grey); the text of the empty "Eines davon" is the short "Leer: so nie erfüllt." (it is true under
  "Wiederholen bis", in "Keines davon" and in another "Eines davon" too). A folded block keeps the same
  words short at its head (`FlowFoldMarks.vue`, like "Wert fehlt"; `data-fold-note`; the empty loop
  says "Schleife ohne Bedingung", the full words are the tooltip).
  **Only disabled things count as empty (counter-review G3):** HA skips a disabled condition as if
  it were not there (`disabled_condition` gives `None`, the tests only stop at `False`), so a list
  in which everything is disabled (`isListInactive`) gets the same hint, led by "Keine aktive
  Bedingung" / "Nichts Aktives darin" (`AlwaysNote.isActiveOnly`, the lead words are the parameter
  `{lead}` of the texts, `noteLeadKey`). A disabled block, or one under a disabled block
  (`FLOW_IN_DISABLED`, provided by `FlowBlockBranches`), shows no hint at all, HA skips it; the folded
  head leaves out disabled blocks too and shows no such mark under one, and for a list with only disabled conditions it says
  "Schleife ohne aktive Bedingung" / "Nichts aktiv: …" (`flow.fold.*Active`). The dry run counts a
  `while` with only disabled conditions as one without (`repeatReason`) and gives it its own reason code `repeatWhileEmpty` instead of
  `repeatTimes`. **Measured in the lab, 18.12.2026, on HA 2026.12.2 and 2025.8.0, the same in both**
  (`Werkzeuge/blueprint-probe/s106-g3-deaktiviert.mjs`, only the action `event`, 17 cases per version, all as
  the hints say): `while` with only disabled conditions repeats until stopped (a disabled and a false one do
  not run it); `until` with only disabled ones runs once; `if`, a `choose` option and "Alle davon" /
  "Keines davon" with only disabled conditions are met, "Eines davon" is not; a mixed list is decided by its
  active conditions alone; a disabled block with an empty `while` is skipped, a disabled empty group counts
  as not there. Before, the same was read from the source of HA (`helpers/condition.py`,
  `helpers/script.py`, tag 2025.8.0).
- **Details of the review fixes:** the menus after a drop open at the list's own "+ Aktion", not at
  "+ Sonst" / "+ Option N" (`addButtonOf` skips `data-branch-add`); taking out a "Sonst" (a `set` to
  nothing) lets go of the folded blocks under it (`remapFoldedAfter`, `utils/flow/foldRemoved.ts`);
  the save line of an own blueprint says "Option hinzugefügt / verschoben / verdoppelt / entfernt"
  for the options of "Auswählen" (`FLOW_OP.option…`).
- **Known:** the run shown on the blocks ("Im Ablauf zeigen") is mapped by path onto the draft, as for
  moved blocks: after an option is removed or moved in the draft, an older run marks by its old number
  until it is saved.

## Folding and descriptions (0.17.0, Funde 16 and 17)

- **Folding.** Every block with branches (Wenn / Dann, Auswahl, Wiederholen, Parallel, Und / Oder, a list
  of triggers, Warten bis) has an arrow before its icon, "Zuklappen" / "Aufklappen" like the groups of
  the list and the folder tree. Folded, the chips and branches give way to one line: the first condition
  in short where conditions lead to actions, "→" the first step, "+ N weitere" for the rest at any depth
  (`foldSummary`); a block in short is its description, else its title with its chips (`shortText`).
  "Warten bis" leads with what it waits for, never with a step of "Zeit abgelaufen".
  **Shorter (Fund 23, owner 14.12.):** a block with a description of its own shows only that, nothing
  after it (the marks of what is missing or gone stay). Without one, the condition leaves out the
  entity the flow's triggers watch anyway (`triggerThingsOf`, provided by FlowView as
  `FLOW_TRIGGER_THINGS`): "Ereignistyp ist 1_short_release → On kurz - Script" instead of "Zustand ist
  <entity> Attribut Ereignistyp ist …". A state condition on an attribute then drops its title and the
  word "Attribut"; any other condition keeps its title and only loses the entity. The condition's own
  description always wins. Matching is by the entities' shown names.
  A value missing inside stays at the head ("Wert fehlt"), and so does something used that is not there
  any more ("Benutzt, was es nicht mehr gibt": an entity, or an ID no trigger has, Session 108,
  finding 11); `utils/flow/foldMarks.ts`. Read-only flows
  fold too, and so do the blueprint flow, the filling in and the steps of a place (`SlotLane`, its own
  key `<flow>#<place>`, kept by the step's place in the steps: `useFlowFolds` option `idPrefix`).
- **Kept** per entry and device (preference `flowFolded`, scope `device`, owner 14.12. F3), by the
  block's place (`actions.2.then.0`); the key of an entry is FlowView's `entityId` (an automation, a
  script, or a blueprint view's own key such as `fill:automation:<path>`). At most 200 entries (the one
  touched longest ago goes) and 300 places each; only well-formed places are read from the storage.
  The user's own changes take the state along (`remapFolded`: moved, removed, duplicated, the copy
  folds too); a new block opens the blocks around its list, so nothing lands out of sight ("Wohin
  genau?" offers the branches of a folded block too). A block moved in HA starts open. **A new change
  type that moves blocks between lists needs its case in `remapFolded`.**
- **The app opens, it never folds by itself** (0.17.1, Fund 46, owner 19.12.: "in details bestehen
  bleiben"; replaces the rule of 14.12. and 15.12., folded again as soon as nothing was shown). What a
  run or "Zur Stelle" opened stays open **for the view only**: until the user folds it or leaves the
  page. The kept state does not change, so the next time the entry is folded as the user had it.
  - Where: `openedOf` in `flowFoldsStore`, beside the kept state, never written to the browser. Not in
    `useFlowFolds`: a change of the tab builds the flow anew. A block is folded when it is kept folded
    and not opened for the view. The user's changes take both along (`follow`, "Rückgängig" too); a new
    step in a block that stands open for the view does not give up the user's fold.
  - The end: `useDetailLeaving` (in `StudioView`) knows the open page (entry, blueprint, filling in …)
    and calls `endView` when another one opens. Tabs, and the navigation beside an open page, do not
    count.
- **A run** shown on the flow ("Im Ablauf zeigen") opens the folded blocks it went into (status other
  than not reached, not taken, disabled, not fired): `useRunFolds` in `EntryFlowTab` (for an entry made
  from a blueprint with the blueprint's flow and the states of its fixed blocks, 0.17.3). "Ausblenden" only
  takes the marks away; another run opens its blocks too. The states are worked out anew with every
  change of the flow, every step of a running run and every change of the tab, so **only a block the run
  reaches newly** opens then: what the user folded stays folded. `reachedBefore` keeps what this showing
  (`tracesStore.showings`) had reached, by the places the run names itself, so a moved block does not
  look newly reached. A click on "Im Ablauf zeigen" counts anew, also for the same run.
- **A place a blueprint page points at** (0.17.0, Fund 25): `openAround` in `useFlowSection` opens the
  folded blocks around it (`blocksAround`) and the section "Ablauf" itself. Every jump does, also a
  second one to a step the user folded away since: "Zur Stelle", ▲ ▼ in a tile's window, a fixed
  value's tile, the rows of the page "Teilen". They all go through `scrollToBlock` in `useRecipeShow`.
  **Only a jump opens** (0.17.1, review finding 4): that a step is the current one does not, because its
  address changes with every step above that comes or goes, and that opened what the user had folded.
  Making a place "Fest" is no jump either (`RecipeViewFolds.spec.ts`).
- **Resting while dragging** (F2): a drag that stays ~0.7 s (`FOLD_DWELL_MS`) on a folded block's head
  opens it, and it stays open; the head shows a dotted frame meanwhile. The one place is
  `useFlowFolds.dwellOver(element)` / `endDwell()`: a drag onto the flow calls it on every move with the
  element under the pointer (the folded head carries `data-folded-block`). Dragging entities from the
  list does (`useFlowEntityDrop`, option `folds`); dragging blocks (Fund 14) uses the same.
- **Description** (HA's `alias`, which HA's editor calls "Umbenennen"): "⋮ → Beschreibung" ("Beschreibung
  ändern" with the text below when there is one) turns the head into a field right after the title, no
  dialog (`InlineNameInput` as renaming does); it is set at the block's `position`, not its id (the steps of
  a place carry the place's key in their id). Enter or clicking elsewhere takes it, Escape leaves it,
  empty removes the key. One line of plain text (pasted line breaks become spaces), at most 100
  characters: over that nothing is cut, the field stays open and a line says "Höchstens 100 Zeichen,
  jetzt 120 …". Shown in the head ("Wenn / Dann · Taste 1 kurz"); folded, it is all the line says
  (Fund 23). Every block but a list of triggers (HA takes only its one key: `isWithoutDescription`); on the
  short form of a template condition (a plain string) the menu line stands grey. An alias written in HA
  shows now as well (before 0.17.0 it was only kept), a number like `alias: 2024` too. The backend checks every new or changed one again
  ([../api.md](../api.md)); one HA already has stays as it is, also a number like `alias: 2024`, and
  an `alias` inside `event_data` or a trigger's `options` is no description (review 16.12., finding
  20: 0.17 refused saving such flows, 0.16 took them). Sharing an own blueprint reads it like
  words ("Bevor es rausgeht": an entity ID or address inside it is found).

## Editors

`editorForSelector` maps HA selectors: entity, area, number (also `color_temp`), boolean, select →
choice, automation_behavior → choice (`BEHAVIORS`, HA's words from `flow.behavior`), duration, time, date,
text, template, icon → text, state → values (one or several states of the block's target, or the values
of an attribute of theirs). A value
that is a template (`{{ … }}`) always gets the template editor: the formula window with "Ergebnis jetzt", and its chip reads
two simple patterns in words or shows the formula, red for an entity HA does not have; an entity goes into it
with its state or an attribute (0.18) (0.17 #7, see
[templates.md](templates.md)). Classic fields have their own mapping
(`classicFieldEditor`). Values that cannot be a chip (objects, lists of objects) get no editor and stay
read-only. So does a list where the editor is one text field (`canShow`): it would look empty, and
typing would replace the whole list.

**The value of a number entity** (0.18, Fund 88): HA calls `value` of `number.set_value` a text and gives
`input_number.set_value` bounds no helper has. `withTargetNumber` (`toDisplayFlow/targetNumber.ts`) makes
both a number whose editor names its target (`limitsOf`); min, max, step and unit come from
`EntityOption.limits` in the open window (`useNumberLimits`): the tightest of several targets, step and
unit only when all have the same, none for an area, device, floor, label or an unknown entity. A number
outside is said in a grey line under the field, never refused. A number written as text ("21.5") opens as
one, stays as it is untouched, and is written as a number once changed; another text keeps the text field.
As a blueprint's setting it is a number without bounds: the entity is a setting of its own there.

**What "Medien abspielen" plays** (0.18, Fund 181): HA describes `media_player.play_media` with one field
`media` and takes only an object there, `media: { media_content_id, media_content_type, metadata? }`; a text is
refused when the step runs. `setAndMissingFields` (`toDisplayFlow/mediaField.ts`) shows two fields with the words of
HA's own editor, "Medieninhalts-ID" and "Typ des Medieninhalts" (suggestions, any other type can be typed), both
required. `ChipEdit.whole` writes the object in one change where more than the one value changes: a text saved for
all of it becomes the object, and what `metadata` said about the old medium (`title`, `thumbnail`, `media_class`,
`children_media_class`) goes, as in HA's editor; the rest of it stays. Untouched it stays word for word. One formula or
one ingredient for all of `media` stays one chip. A step with `media_content_id` / `media_content_type` right under
`data` (HA 2025.8.0 describes it so) keeps that form and is not asked for `media`: HA refuses both together. Other
actions with a selector `media` are as before (`assist_satellite.*` takes a text or an object, `attachments` of
`ai_task.*` is a list and read-only).

**Hand-made blocks** can do what HA's own editor can, read from its source (frontend 20261028.6 and
20261125.1) and from the schemas in HA's core:

- **Several values** (`values`: states, trigger IDs) are picked from suggestions or typed. HA's editor
  keeps even a single state as a list, so a list is the usual form; what it was it stays (`listValue`).
  HA's "any state" is `null` (only `from` / `to`, not of an attribute) and excludes all others.
- **States** are shown and suggested in HA's words, and typing the word is enough. What somebody types
  may be the state itself, though: the state of a sensor and the value of an attribute can be any text, so
  there a word only counts when it is one of those suggested (`meaningOf`). Suggested is what the entity
  says it can be (`options`, `attributeValues`), else the usual states of its domain and the one it has now;
  in an action only the first, because anything else would fail there (`isOwnOnly`). Where HA takes exactly
  one (`isSingle`), a suggestion is taken at once and replaces the one before.
- **Options of an action (0.18, Fund 120):** where one value of an action goes to targets that all list
  what they take, and HA itself checks it (`areOptionsKnown`: `select`, `input_select`, a climate's modes,
  the attributes in `CHECKED_ATTRIBUTES`), the window has no field for another value: the heading is
  "Optionen", a click takes the option and closes, no "Übernehmen". Another value is still possible as a
  formula ("Helfer oder Formel"). Where HA does not check (source, sound mode, effect, fan speed, a field of
  an own script: `isCheckedByHa`) what is listed are suggestions and the field stays, since a TV also takes an
  app's ID it does not list (Fund 171). With a
  whole area, label or device among the targets (`StateSource.isOpen`), an ingredient, or an entity that
  lists nothing (or is not loaded) the field stays. Several targets: all their options are offered.
  "Ersetzen durch …" under a stored word applies at once there, like a click on the option: the window has
  no "Übernehmen" (review 319/317, finding A). An ingredient that only has its **default**
  (`StateSource.isDefault`) counts as an ingredient: whoever fills the blueprint in may take another
  thing, so the default's options and number limits are no limit (finding C).
- **A value a target does not have** is said, never refused: the line in the window names the first such
  target, the chip gets the warning's frame and the block a line under it. Only what HA itself checks
  says "Home Assistant bricht hier beim Ausführen ab" (`CHECKED_ATTRIBUTES` and the state itself); of a
  source, an effect or a fan speed each integration decides alone, so there the window keeps its usual
  line and the block says nothing. Nothing while the entity list is not loaded, nothing about formulas,
  ingredients and the fields of an own script (`StateSource.isUnchecked`: a script takes any value, only
  what it does with it may fail, finding D). Shown in the flow of an automation or script, of a blueprint
  and of a place for own steps; the flow asks for the entity list once, not at every redraw.
  An ingredient of a blueprint has no entity to ask (`StateSource.places`): there the usual states of its
  kinds are offered, and the names of attributes HA has words for (0.17.0, Fund 43; see
  [blueprints.md](blueprints.md)).
- **A text that is no state is said, never refused** (0.17.0, Fund 43): HA compares with the state, so
  "Bewegung" at a motion sensor is never met. The line under the field says what is saved and what the
  thing knows; a stored word that stands for a state ("Erkannt") gets "Ersetzen durch „Erkannt“ (on)",
  which changes the window only, HA on saving. `knownStates` lists every state or answers null where
  nobody can: sensors, zones of a person, selections HomeAce does not know, an ingredient of any kind.
  There "Unbekannt" may be the state itself: a stored one is left alone, a typed one becomes `unknown`
  and the line says so ("Wird als „unknown“ gespeichert …"); but for sensors a word HA shows for some
  other thing gets the line as well. A text helper (`input_text`, `text`) and the value of an attribute
  (`isPlainText`) are a text as it stands there: no line, no link, and a typed word stays that word. A
  helper as the wanted state (`input_select.x`, HA reads its state) and an ingredient's marker are no
  words. The line keeps two rows free from the start, so nothing below moves; with a note above the
  buttons as well (a trigger's state in a blueprint) the window is higher from the start
  (`chip-editor--noted`). A new domain with a fixed list of states goes into `DOMAIN_STATES`, or into
  `WORDED_DOMAINS` when HA has words for all.
- **Several rows** (`rows`: times, event types) are typed one below the other; helpers among the times
  show by name. A text with line breaks keeps the large field.
- **Ways to give a value** (`ChipEdit.variants`; in actions a fixed value or a formula, see
  [templates.md](templates.md#rules)): a number or the value of an entity (limits), a clock or
  a helper or timestamp sensor (times), "ist" or "ist nicht". The last are two fields in HA (`to` and
  `not_to`), and HA takes only one: `useFlowPopover.apply` sets the new one and removes the old one,
  unless the new place is around the old (a time replaces `at: { entity_id, offset }`). Nothing given in
  the new way leaves the value alone. Such a window has the size of its largest editor from the start.
- **The last limit of a numeric state stays** (R36-6, 0.17.0): HA refuses a numeric state without
  `above` and `below` (400 on saving, lab 2025.8.0 and 2026.12.2). With only one of them, its
  "Entfernen" is grey (`ChipEdit.keepReason: "lastLimit"`, set in `classicChips.ts` `lastLimit`), with
  the reason as tooltip and as a line above the buttons (`flow.edit.keepLastLimit`), the app's pattern
  for "geht hier nicht". Same popover in the flow editor and in a blueprint's flow.
- **A helper's time with an offset** is two chips; `wrap` puts both together, and without an offset only
  the ID is left. The offset is text ("-00:05:00"), HA's editor takes nothing else there.
- **What HA takes only together or only alone** is not offered otherwise (`canAdd`): an offset of the sun
  condition without its event, `for` next to an attribute in a state condition, a response of a stop that
  is an error.
- **Defaults** (`CLASSIC_DEFAULTS`): "bei Zeitüberschreitung fortfahren" of a wait with a timeout, "wegen
  eines Fehlers" of a stop stand in the quiet line.
  Choosing "Nein" there leaves `error` out instead of writing `error: false` (`LEFT_OUT_AT_DEFAULT`, through `wrap`):
  HA 2025.8 refuses `error: false` next to a response variable. What a flow has written already stays until it is changed.

**What "Übernehmen" sends** (`useChipEditorValue.ts`): the config stays as the user wrote it.

- Applying without a change changes nothing (`inputState`), and choosing what is chosen only closes.
- A value keeps its type (`typedValue`, `listValue`): HA tells `5` from "5" and `true` from "true", so a
  state or an attribute limit that turned into text would no longer match.
- A duration keeps its form (`joinDuration`): "00:05:00" stays text, seconds stay a number. Only a new
  one is written as HA's editor does (`{ hours, minutes, seconds }`).
- A text with line breaks gets the large field, whatever the selector says; a one-line field drops them.
- `entity_id: all` (or `none`) stands alone (0.17.3, Fund 64): HA reads the word only as the whole value
  (`cv.comp_entity_ids`), never inside a list, so a lamp chosen in the picker next to it takes its place and
  the row of `all` goes (it stands only while `all` is picked; `togglePick` / `toggleEntity` in `utils/flow/entityMatch.ts`). The row says so
  before the click (0.17.3, owner 21.12.): it names the word in the app's words, "Alle Entitäten" (`none`: "Keine
  Entität", `picker.matchWords`), with the grey line "steht nur allein, eine andere Auswahl ersetzt es"
  (`picker.alone`), no longer "Gibt es in Home Assistant nicht mehr" like an entity that is gone (`heldRows` in
  `useEntityPicker.ts`; `EntityPickerHeld.spec.ts`). No hint after the click, no dialog. Applying `all`
  untouched sends nothing, so the text stays `all`, never `["all"]` (`ChipEditorPopover.spec.ts`).
  The chip of an `entity_id` says the same word, also on hovering (Session 140, owner 22.12.:
  `FlowTexts.matchWords` from `useFlowTexts`, `withMatchWords` in `entityChip`; only for `entity_id`, an
  area may be called "all").

**Copies** of the config or the catalog go through `plainCopy`, never `structuredClone`: the running app
hands out Vue proxies, which it refuses (`DataCloneError`). Plain objects in a unit test do not show
that; use `reactive()` there.

**Durations** (`duration.ts`) are read as HA reads them: "HH:MM" is hours and minutes, a sign and
fractions of a second count, objects may have days and milliseconds. The duration editor (h / min / s, days
and milliseconds where HA's editor has them, milliseconds also where the value has some) only gets a value
it can hold exactly (`splitDuration`). Finer than a millisecond, a text is edited as text and an object stays
read-only. How a value may be negative
depends on the field (`durationKind`): an offset (`mode: "offset"`, also of the classic sun trigger) has
"Kein Versatz | Vorher | Nachher" and reads "30 min vorher", one with `allow_negative` has "+ | −", all
others have neither. Without an offset the fields are locked, not gone: the window keeps its size.

**`mqtt`** is a described block like any other, with two particularities (`mqtt.ts`). HA takes its fields
beside `trigger` and under `options`, but not mixed (checked with 2026.11.2 and 2026.12.0b3): they are read
and written where they are (`placeOfValues`), a new one gets `options`, as from HA's own editor. And HA
describes only topic and payload, only once the trigger was used or its integration runs, and has words for
it only with the integration: `mqttEntry` adds `value_template`, `qos` and `encoding`, and stands in for
the description and the words when there are none.

The entity picker supports free word order and folded umlauts, criteria area / label / kind, an area view
with device cards, and "Alle Lichter · Wohnzimmer". The last writes `target.area_id` and removes the entity
list (`onApplyArea`). Suggestions: entities the flow already uses, then the entry's area.

## Recipes

- **New hand-made block kind:** add it to `CLASSIC_KINDS` (order = menu order) and a template in
  `blockTypes.ts`. Rendering goes in `utils/flow/toDisplayFlow/` (structural: `structuralBlock` /
  `loopOrWaitBlock` in `actions.ts`, classic: `CLASSIC_*_FIELDS` in `triggers.ts`, `REQUIRED_FIELDS` in `blocks.ts`), the icon in `CLASSIC_ICON`, the
  title in `flow.titles.<kind>` (or `<kind>_<section>`) in all five locales, plus a test in
  `utils/flow/__tests__/flowDisplay.spec.ts` / `flowBlocks.spec.ts`. The demo home should contain an example (`backend/src/demo/demo-home.ts`).
- **New value editor type:** extend `ValueEditor` in `types/editor.ts`, map it in `valueEditors.ts`,
  render it in `ChipEditorPopover.vue` (its value in `useChipEditorValue.ts`), and convert input in `editValue.ts`.
  Applying it untouched must change nothing: add a case to `ChipEditorPopover.spec.ts`.
- **Block menu entry that opens something in the block** (like "Beschreibung"): an option of
  `useFlowPopover` (`onDescribe`) that FlowView and `SlotLane` both pass, never a `FlowChange` of its own.
- **Block menu action:** `BLOCK_ACTION` + `blockChange` in `utils/flow/blockMenu.ts`, its line in
  `composables/flow/useBlockMenu.ts`, a new `FlowChange` type in `types/editor.ts`, and its handling in `applyFlowChange`, `remapFolded` (folded blocks), `opOf` of
  `ownBlueprintStore` (the save line of an own blueprint).
- **Block menu entry of a view around the flow** (0.17-Fund 15, own blueprints): not a `FlowChange` but
  `BlockExtras` passed to `FlowView` as `block-extras`; its values carry the prefix `x:` (`EXTRA_PREFIX`)
  and go to `extras.pick` / `extras.addPick` ("+ Aktion"). A follow-up question opens a second menu at
  the same anchor. A line that cannot be picked is `isDisabled` with its reason in `sub` (grey, as in
  `QuickMenu`). Example: `composables/blueprints/useOwnSlots.ts`.

## Dropping entities from the list

With the filter "Entitäten" on, plain entities can be dragged from the list onto the flow
(`EntityListRow` → `usePlainEntityDrag`; browsers hide the drag data until the drop, so the targets read
the dragged entity there). Entry rows (helpers, scripts, scenes, automations) are a source too: their
drag keeps `ENTRY_DRAG_TYPE` (folders move them in their own scope) and allows `copyMove`; only the
dragged row goes into a flow, never the ticked ones. The open entry is no target for itself
(`selfId`, reason `self`), so nothing runs itself. Scenes and buttons trigger ("Wird ausgelöst") but
have nothing to check (`noCondition`).

- **Targets:** every list of the flow (`dropTargets`): the sections, their branches, and lists of another
  kind inside them, like the conditions of a Wenn block or the triggers a wait is for; the new block goes
  to the end of that list. The innermost list under the pointer wins (`closest("[data-drop-key]")`:
  sections set it on `.flow-view__blocks`, `FlowBlockBranches` on a branch, or on each of the two lists
  of a choose option). An option's conditions and actions are two elements with a heading each
  (`.flow-branches__list`, `data-branch-list`), so a drop goes where it is aimed: a light on
  "Bedingungen" is "Ist an", on "Aktionen" "Einschalten" (0.17.0, Fund 40; until preview.5 one element
  with `data-drop-alt`, where the actions always won). Their target name is "Option 2 · Bedingungen"
  (`AddTarget.label`) in the sign, in "Wohin genau?" and in "Verschieben nach …". The head of an option
  and the gap between its two lists belong to neither: they are part of the list around the block, so
  a drop there lands in that outer list (its section or branch) and the sign names it.
- **Marks:** lists of another kind that take the dragged entity are finely dashed while it drags (`openKeys`); the one under the pointer gets frame, tint and shadow (`styles/dropTarget.css`). A
  section that cannot use it itself is not dimmed then and says so ("Passt hier nur in die gestrichelten
  Felder").
- **Signs:** while dragging, only the section under the pointer (`chipSection`, prop `isPointerHere`) shows what a drop does ("Loslassen: neue Aktion") or why it
  cannot ("Ein Messwert lässt sich nicht steuern."). The signs float (absolute), so nothing moves under
  the pointer. A branch says which one it is with its condition ("· Lawn moisture unter 20"), because
  "Dann" of a Wenn block reads like the section "Dann".
- **Unclear drop:** onto a section that has branches, but not into one → "Wohin genau?" lists the
  section's end and every branch of its own kind; then the choices.
- **Choices** (`entityFit`): triggers and conditions from the entity's states (device class tells a
  motion sensor from a door contact; passing states like "opening" are left out); a measured value
  offers "Steigt über / Fällt unter …" with its current value as the limit, so the block is valid at
  once. A scene or button ("wird ausgelöst") and an entity without known states ("ändert sich") get a
  state trigger with `not_from` and `not_to` set to `unavailable`/`unknown` (`anyRealChange`):
  without them it fires when the device drops out and comes back (a button "presses itself" when its
  device restarts), and with them HA also ignores changes of attributes alone. Both show as chips
  ("nicht von", "nicht zu"; `CLASSIC_TRIGGER_FIELDS` in `toDisplayFlow/triggers.ts`, `LABEL_KEYS` in
  `useFlowTexts.ts`). Actions only those HA describes (catalog), named by HA, with HA's defaults and `target.entity_id`.
  Sensors say why they cannot be told anything. One choice goes in at once. A script offers
  "Ausführen" (a direct call `action: script.<scriptKey>`, which waits, as HA's own editor adds a
  script; needs no catalog entry, so a script created a moment ago works too) and "Starten, ohne zu
  warten" (`script.turn_on`). Choices may carry an explanation (`sub`), shown wrapped in the menu.
- **Event entities** (a remote's buttons, a doorbell; 0.17.0, Fund 13): on "Wenn" one choice per kind
  of event the entity lists (`attributeValues.event_type`, in HA's order), "Ereignis: 1_short_release"
  with HA's word for the kind where HA has one (`ChoiceLabel.attribute`). It becomes HA's trigger
  "Ereignis empfangen": `trigger: event.received`, `target.entity_id`, `options.event_type: [kind]`.
  Below them "Beliebiges Ereignis" (`anyRealChange`) and "nicht erreichbar". At most 40 kinds, kinds
  over 100 characters are left out; then the second line of "Beliebiges Ereignis" says how many more
  the block's chip "Ereignistyp" offers. An HA without `event.received` in its catalog (before 2026.4,
  or 2026.4–2026.6 without Labs) gets only "Beliebiges Ereignis", whose second line says "Tasten einzeln
  wählen: erst mit neuerem Home Assistant"; that choice opens the menu even alone (`isAsked`), so the
  line is read. "Und nur wenn" says "Hat keinen Zustand …" like a button (`MOMENT_DOMAINS`), "Dann"
  says it knows no action. The backend sends at most 500 values per list, each at most 255 characters
  (`lookups/value-lists.ts`).
- **Event values** (a dimmer that sends `button: up`, a dial with `direction` and `speed`; 0.17.0,
  Fund 18, generic, no device names): an event entity "sends values" when its attributes hold keys
  besides `event_type`, `event_types` and HA's own (`EVENT_OWN_ATTRIBUTES` in
  `lookups/event-values.ts`; only text values, at most 10 keys, each at most 255 characters). Form b
  (owner 14.12.): one `event.received` trigger per kind with HA's trigger `id`, the value checked by a
  "Wenn / Dann" in "Dann": `if: [{condition: trigger, id}, {condition: state, entity_id, attribute,
  state}]`, `then: []`. Never in "Und nur wenn" (`entityFit` gives `eventCondition`, grey with the
  reason). On "Wenn" a kind of such an entity opens a second menu (`eventStage`,
  `composables/flow/useEventValueMenu.ts`): the values HA's history saw for that kind ("Nur bei up",
  pairs "direction ist right · speed ist step" become two conditions), "Wert selbst eintragen" (a
  condition with an empty state, the block says the value is missing) and "Bei jedem „…“" (only the
  trigger). History: `GET /api/entities/:entityId/event-values` (10 days, newest 500 events,
  `eventValuesStore`, 5 min cache); the menu waits up to 1.5 s for it, loading starts when a drag begins
  or the menu opens. **Live learning** (new pattern, owner 14.12.): while the menu is open, values that
  arrive by the live stream (`events` in `states`, see [live-updates.md](live-updates.md)) appear as
  choices, marked "Gerade gekommen"; the note "Fehlt eine Taste? Drück sie jetzt …" says that existing
  automations still react ("Taste" only when the key is `button`, else neutral). `planEventCheck`
  (`utils/flow/eventChecks.ts`) finds an existing trigger for entity + kind (gives it an `id` if it has
  none) and adds only the if/then; the same value twice only flashes the existing check with a toast.
  The trigger shows a line (`useEventCheckLines`, `data-event-check`): "Kommt bei jedem „button“.
  Geprüft in „Dann“: up; down." or, unchecked, which attribute holds the value. "Warten auf" (wait for
  trigger) and a blueprint place lane offer the kind only; the value stage stays grey with a line that
  an if/then after it checks (Leitstand A, B). A blueprint's own flow works like an automation. The
  same steps from the list drop, the context menu "Hinzufügen zu …" and "Wohin genau?".
- **One more value, and values to click** (0.17.0, Fund 29, owner 15.12.: "was mache ich, wenn ich
  die anderen namen nicht kenne?"): the trigger's line ends with a link (`EventCheckLine`,
  `data-event-check-more`, class `.text-link` in `base.css`): "Weitere Taste prüfen …" once a value is
  checked, "Taste prüfen …" before ("Wert" instead of "Taste" unless the key is `button`). It opens the
  same value menu as a drop (`useEventValuePicker`, shared with `useEntityChoices`); the pick goes
  through `planEventCheck` (one new Wenn / Dann, the same value twice flashes). Only in an editable
  flow, for the flow's own triggers of an entity that sends values and of exactly one kind (with
  several kinds a pick would add a trigger of its own); not in a blueprint place lane. The value window
  of a condition on such an attribute ("Attribut button ist …", `ChipEditorSuggestions`,
  `useEventValueSuggestions`) offers the values as suggestions to click, several at once as before:
  HA's history for the kind its Wenn / Dann asks for ("Auslöser ist …" beside it, `eventTypesAt` in
  `utils/flow/eventCheckKinds.ts`; every kind when the branch does not tell), the last event's value,
  and live learning ("Gerade gekommen" on the chip; `valuesOfKey`). Above them "Fehlt eine Taste? …",
  below them where the values come from (read, being read, or not readable), as in the menu;
  filtered by kind, that line names the kinds in HA's word ("…, für „hold“", owner 15.12.). Labels
  are in the words the chosen values have; a typed value and a chosen one the history does not know
  stay. Only for a condition on one entity. `FLOW_EVENT_LINES` hands down both: the lines (`lines`)
  and the kinds of a check (`typesAt`).
- **The trigger ID follows kind and device** (0.17.0, Fund 33, owner 17.12.: a copied automation
  switched from press_release to hold still said "Ausgelöst durch … · press_release", and "Weitere
  Taste prüfen" added more of it; the same after a copy for a second switch). Until G2 the ID showed
  only in "Ausgelöst durch"; whoever "repaired" it there by hand broke the automation (since G2 it
  shows at the trigger, and changing it there takes the conditions along, see "Trigger IDs").
  So an ID in HomeAce's form ("<name> · <kind>", " 2" … for a taken one, the name `idNameOf`: the
  device's, else the entity's; `utils/flow/ownTriggerIds.ts`) follows in the same step:
  `applyEditorChange` (`utils/flow/triggerIdFollow.ts`, used by `editorStore.applyChange`, which
  gets the names from `EntryFlowTab`) renames it and every `condition: trigger` of the flow that
  asks for it (one ID or a list, at any depth, disabled ones too). Kind: a kind the trigger lost
  becomes its one new kind; the name part stays as it stands (the device may have another name by
  now). Device: the name part becomes the new device's, but only when it is exactly the old device's
  name now (a renamed device or the user's own name stays). Both one after the other or at once
  work, and going back gives the same config, so nothing is left to save. The new ID is free against
  the other triggers and against every ID a check asks for (a forgotten Wenn / Dann must not start to
  run). Only the draft changes. It stays as it is for an ID the user chose (it does not end in
  " · <old kind>"), an ID that still fits, a trigger of several kinds or none afterwards (no one kind
  to name), several entities or one HA does not know, a kind given by a formula, an ID another
  trigger shares (the checks are that trigger's too), and in a flow where a formula may read the ID
  or names the old one (formulas are never rewritten). "May read" (review K1, `readsId`): every word
  `trigger` counts, unless one field other than `id` follows it (`trigger.to_state`,
  `trigger['to_state']`, `trigger.get('to_state')`); so `{{ trigger }}` handed to a script,
  `{% set t = trigger %}`, `| attr('id')`, `.items()` and `[key]` keep it too. **Then the line says why**
  (owner: "ja b"; same line as "Kommt bei jedem …", `staleTriggerIdPart`, `FLOW_TEMPLATES` provided
  by `EntryFlowTab` with the automation's formulas): "Die ID nennt noch „press“. Eine Formel liest
  sie, darum bleibt sie." with the lost kind, the old device's name, or both; the old device counts
  only when an event entity of HA has that name. Since 0.17.3 also for the other lock, a second
  trigger of the flow with the same ID (`keptWhy` in `useEventCheckLines`): "… Ein weiterer Auslöser
  hat dieselbe ID, darum bleibt sie." (`flow.eventCheck.idKeptShared`). Not in "Warten auf" (its ID is no "Ausgelöst
  durch"), not in an own blueprint (`ownBlueprintStore.changeFlow` keeps `applyFlowChange`:
  automations made from it may ask for the ID in steps they filled into a place, which this view does
  not see; no note there either).
  **The checks follow the device too** (review K3, its own commit for the owner to decide; the copy
  for a second switch otherwise still checked the first switch's button while its ID looked right):
  with another single event entity at the trigger, `followDeviceChecks`
  (`utils/flow/checksFollowDevice.ts`) moves every value check on the old entity
  (`condition: state` with an attribute, directly in the `if` of a Wenn / Dann whose "Ausgelöst
  durch" asks for this trigger's ID alone) to the new one, a list of one stays a list. The value
  becomes empty only when the new device surely never sends it (review N1, `isSurelyGone`): its value
  names are known (`knownKeysOf` in `utils/flow/eventValues.ts`: its last event, its history when
  read; `EntryFlowTab` hands them in as `EventDevices.keysOf`), this one is not among them, it is
  not `event_type` (every event entity has it) and the value is no formula. Known means the device
  had events: one whose events bring no values at all is known to send none, by the rule of Fund 18
  (review N2; a wall switch that only names its buttons, "2_short_release", gets an empty list, a
  device before its first event gets null). Then the chip says "Wert fehlt", as after "Wert selbst
  eintragen" (another model: the dial sends `direction` and `speed`, no `button`; the wall switch
  sends nothing). In doubt the value stays: a new dimmer that was never pressed keeps "up", and a
  wrong pick and back gives the automation as it was. Going back after an emptied value keeps it
  empty; "Verwerfen" brings HA's back. Pitfall: like Fund 18, only the last event counts until the
  history is read, so a device whose last event was a kind without values counts as sending none.
  It
  follows whether the ID is HomeAce's or the user's and whether a formula keeps the ID; it moves
  nothing for an ID another trigger shares, a trigger without ID, several entities, other
  conditions, checks inside "und"/"oder", a Wenn / Dann that also asks for another ID, or choose.
- **… and the value** (0.17.3, Session 108 finding 12, owner: "ja, nur der Wert"): every other
  trigger got its ID from "Ausgelöst durch" as "<name> · <value>" (`triggerIdPicks`: "Flur Bewegung ·
  on", "Bad · above 20", "time · 07:00:00"). Changing what it waits for ("zu Aus") renames the ID in
  the same step ("Flur Bewegung · off") with every `condition: trigger` that asks for it, as above:
  `valueRenameOf` (`utils/flow/triggerIdValueFollow.ts`), tried by `applyEditorChange` when
  `renameOf` has nothing (an "Ereignis empfangen" stays with `renameOf`). The value part is
  `valuePart` of `triggerIdChoices.ts`, before and after; the trigger is the shortest place on the
  change's path with `trigger` or `platform` (`triggerPathOf`, shared with `eventTriggerPath`; a
  list of triggers in the list goes one step deeper). What both follows share (`triggerPathOf`,
  `renameTo`, `askedIds`, `renamed`) lives in `utils/flow/triggerIdRenameSteps.ts`, so neither file
  imports the other's. **Only the value follows:** the name part
  stays as it stands, also when the trigger has another entity by now. The same locks as kind and
  device (`renameTo`, one function for both): an ID the user chose (it does not end in " · <old
  value>", " 2" … allowed), an ID another trigger shares, a flow where a formula may read the ID,
  never onto an ID a check asks for (then " 2"); going back gives the same config. It stays too for
  a kind that changed, a value that is a formula, a blueprint's `!input`, several values or none
  (`valuePart` gives null), and when the user changes the ID in the same step. Only the config
  counts, never a state of the home. The new ID shows in the trigger's quiet chip „ID „…““. **Where
  a lock kept it, the line says why** (Leitstand after review 206: the line of "Ereignis empfangen",
  no new pattern): "Die ID nennt noch „on“. Eine Formel liest sie, darum bleibt sie." or "… Ein
  weiterer Auslöser hat dieselbe ID, darum bleibt sie.", only at the flow's own triggers of an
  automation. The old value is `staleValuePart` (`triggerIdValueFollow.ts`): the end of the ID must
  be a value this trigger can have, by `ownTriggerIdParts`: for a state trigger every state its
  entity can have (`knownStates`, so nothing before HA's words are loaded and nothing for sensors),
  for limits, times, sun, Home Assistant start, zone and calendar their form; other kinds get no
  line. „Küche · Licht“ names no state, so it is the user's own and says nothing. No line either
  where no lock explains it: a value taken away (any change), or an ID that came stale from HA
  without a formula or a second trigger with it.
- **Also often used** (`isCommon`, triggers only): where a menu opens anyway, up to three more come below
  the obvious ones under a heading: "Zustand ändert sich" (any real change), a state that lasts five
  minutes (no motion, open, on, away, above), and "nicht erreichbar" for five minutes, only for something
  that has a device. One obvious trigger still goes in at once.
- **`script.turn_on` in the flow:** HA calls it "Einschalten", which reads like "activate". `FlowBlock`
  shows it as "Skript starten, ohne zu warten" with an ⓘ that explains it does run the script, only
  without waiting (`isScriptStartBlock` in `utils/flow/scriptStart.ts`, also for the old `service:`).
- **The new block** goes to the end of its list (`insert`) and flashes (`data-block-id`, `nextBlockId`).
- **Context menu (right click, long press, "⋮"):** the entity's menu in the list starts with the same
  targets ("Hinzufügen zu „…“") and its next step offers the same choices, without dragging.

## Trigger IDs (0.17.0, G2)

Owner 18.12. („passt soweit“, example „Flurlicht“): "Ausgelöst durch" picks triggers by their
sentences instead of asking for an ID typed by hand, and a trigger shows its ID.

| What | File |
| --- | --- |
| A trigger's ID chip, "ID" behind "+ Option", the chips of "Ausgelöst durch" (sentences, orange ID no trigger has) | `utils/flow/toDisplayFlow/triggerIds.ts` (`withTriggerIds`, run by `toDisplayFlow` for automations; `triggerEntries`, `triggerConditionsIn`) |
| The choice and what follows a value (IDs given, conditions renamed) | `utils/flow/triggerIdChoices.ts` (`triggerIdPicks`, `triggerIdOptions`, `triggerIdChanges`); `composables/flow/useTriggerIdEdits.ts` (`prepare` when the editor opens, `follow` on "Übernehmen", the flash) wired in `useFlowPopover` (option `flow`) |
| The quiet line under a block's sentence (defaults, the ID, "Aktiv, wenn …") | `components/flow/FlowBlockQuietLine.vue`, `utils/flow/quietChips.ts` |
| The choice in the chip window: the triggers, rows for IDs no trigger has, "Andere ID …" | `components/flow/TriggerIdChoices.vue` (inside `ChipEditorPopover`, fixed height like "values") |
| The lines before the change and the buttons of the chip window (`note`, `keepNote`, `liveNote`) | `components/flow/ChipEditorButtons.vue` |
| What the typed or picked IDs lead to (an ID another trigger has, a formula that reads the number) | `utils/flow/triggerIdNotes.ts`, as `liveNote` from `useTriggerIdEdits` |
| The one rule of what a condition asks for after a rename, and the rename a change makes | `utils/flow/triggerIdRename.ts`; the steps an own blueprint keeps besides its flow: `utils/blueprints/placeTriggerIds.ts` |
| Types (`TriggerIdRole`, `ChipEdit.triggerId`, `note`, `keepNote`, `liveNote`, `TriggerIdUse`, `BlockChip.isSentence`, `DisplayBlock.idChip`) | `types/flowChips.ts` (named in `types/editor.ts` too) |
| Texts | `flow.triggerId.*` in the locales, read by `composables/texts/useTriggerIdTexts.ts`, handed to `toDisplayFlow` as `FlowTexts.triggerIds` |

Split off in the same change to keep the files in size: the mode row (`FlowModeBar.vue`, its classes
stay `.flow-view__bar…`), the block menu's changes (`utils/flow/blockMenu.ts`), the places of a
recipe (`utils/blueprints/recipePlaces.ts`, still named by `recipeFlow.ts`).

- **The trigger:** its ID stands as a quiet chip „ID „Flur Bewegung · on““ in the line under its
  sentence (where the fields at HA's default stand), also in a read-only flow (then it opens
  nothing). Clicking it opens a text field. Above the buttons: „2 Bedingungen „Ausgelöst durch“
  ziehen mit.“, and if a formula may read the ID (`readsTriggerId`, review K1) that it stays there.
  "Übernehmen" renames the ID in every `condition: trigger` of the flow in the same step (one ID or a
  list as it was, at any depth); where another trigger keeps the old ID, the condition asks for both.
  "Entfernen" is grey with „Wird von 1 Bedingung „Ausgelöst durch“ benutzt.“ while one asks for it,
  and an emptied field changes nothing then. A trigger without an ID offers "ID" behind "+ Option";
  conditions that asked for its number ("0", "1" …, HA's ID without one) follow the new ID.
- **An ID another trigger has** (Session 108, finding 2): HA takes the same ID twice, so the window only
  says so while the text is in the field: „Diese ID hat schon „Zustand ändert sich Flur Bewegung zu An“.
  Bedingungen gelten dann für beide.“ (several: „… haben schon … für alle.“; a trigger without an ID
  counts with its number). The line stands under the field (`liveNote`), its room is kept from the
  start, and there is none in a flow with one trigger. Renaming back does not part the conditions
  again: which of them meant which trigger is gone; "Verwerfen" is. **In a place for own triggers**
  (0.17.3, Session 109, gap 3) the same line names the other triggers of the place and the blueprint's
  triggers around it (`idFlow` in `useLaneFlow`, from `SLOT_STEPS.triggersAround`; their ids get the
  mark `around:`, so none counts as the trigger being edited). Other places get no flow there: their
  steps are shown without the triggers of the automation.
- **Duplicating a trigger** (Session 108, finding 3, owner 18.12.): the copy has no ID
  (`utils/flow/triggerCopy.ts`, in `applyFlowChange`, so also in an own blueprint and among the own
  triggers of a place); with the original's it would pass every "Ausgelöst durch" of the original without
  a word. Picked there later it gets its own. The original and its conditions stay. A copied list of
  triggers loses the IDs in it too; the triggers of "Warten bis" keep theirs (no condition asks for
  them). Duplicating a whole automation and "Als Blueprint speichern" keep every ID. **Event entities
  (Fund 18):** a copy on the same event says it comes for every value, and "Taste prüfen" there adds
  the check to the original's ID, as one trigger per kind has the checks; changed to another kind or
  device it gets its own ID with its first check.
- **Where an ID is used besides the blocks** (`DisplayFlow.triggerIdUse`, only with triggers): the
  formulas of the whole config (also `variables` of the automation and of a trigger, as the line of
  Fund 33 reads them), and the defaults of a blueprint's places (Session 108, finding 4).
- **An own blueprint's places:** an "Ausgelöst durch" in the default of a place for own steps is shown
  nowhere in the flow, but counts in „… ziehen mit“ and locks "Entfernen"; the window adds „Die Vorgabe
  von „Danach“ fragt nach dieser ID.“ The new ID goes into it in the same change (`followTriggerId`
  in `ownBlueprintStore.changeFlow`), and into the steps the view cannot show: a default set aside
  while the place is required, and the automation's own steps for a place of a new blueprint
  (`thingValues`; a place made after the rename: `idRenames` in `ownStepsAt`, only for what comes from
  the automation: a condition added meanwhile asks for the ID of now already). Else they would ask for
  an ID no trigger has and never run. **Automations made from the blueprint** keep the steps they put
  into a place as they wrote them, so a new ID never reaches them (0.17.3, Session 109, gap 1): while
  automations use the blueprint and it has places for conditions or actions, the window says so before
  the change, also for a trigger without an ID that gets one (its number goes). **Since 0.17.3, Session
  140 it names who asks:** `GET …/own/asks` reads the values of every automation on the main file
  (`OwnAsksService`, `asksOf` in `backend/src/blueprints/own/own-asks.ts`, the reading in
  `core/flow/triggerIdAsks.ts`: an "Ausgelöst durch" at any depth, a quoted text in a formula that reads
  `trigger.id`; an ID the automation's own trigger place has is left out). The editor asks it when the
  draft opens, when the number of automations changes and back on the tab (`useOwnAsks`, store
  `ownAsksStore`; loaded by `useRecipeFlow`, read by `useRecipeFlowEdit`), and the window says
  „„Heizung Bad“ fragt in „Danach“ nach „fenster_auf“. Danach laufen diese Schritte nicht mehr.“
  (several: „„A“, „B“ und 2 weitere fragen …“, all names when pointing at the line, `noteTitle`); for a
  formula that reads the ID without naming one „Eine Formel von „Heizung Bad“ in „Danach“ liest die
  Auslöser-ID. Prüf dort, ob sie „fenster_auf“ braucht.“ Nobody asks: no line. Until the answer is there,
  or when it fails, the general line of gap 1 stays: „Eigene Schritte in „Danach“ ziehen nicht mit: Fragt
  eine Automation aus dieser Blueprint dort nach dieser ID, laufen sie danach nicht mehr.“
  (`TriggerIdUse.ownStepsElsewhere` from `placesFilledElsewhere`, `ownAsks` once known;
  `ownAskLines` in `utils/blueprints/ownAsks.ts`). **Deleting a trigger** whose own ID no other trigger
  keeps (gap 2, `lostIdOf` in `utils/blueprints/defaultAsks.ts`): the line under "Löschen" and the
  message after it add „Die Vorgabe von „Danach“ fragt nach seiner ID: danach hat kein Auslöser mehr diese
  ID.“ (`defaultsAskingFor`) and the same names as the window (Session 140, in `useRecipeFlowEdit`).
- **A blueprint's place for own triggers** (Session 110, finding 3): the choice of "Ausgelöst durch"
  shows it grey with „Die Auslöser in diesem Platz wählt jeder selbst, darum kann er hier keine ID
  bekommen.“ (`isPlace` in `triggerIdPicks`, by `DisplayBlock.slot`). Whoever fills the place picks its
  triggers; an ID written at the place is thrown away when the flow is read back (`unmarkedFlow`), and
  the condition would never be true. Only a number a condition asks for already (YAML) stays a line to
  take away. The place's block offers no "+ Option", so no ID there either.
- **"Ausgelöst durch":** the chip names the triggers it asks for by their sentences
  (`shortText`, as the folded line and "Verschieben nach …"), quoted, in one chip; an ID no trigger
  has gets an orange chip of its own „Kein Auslöser hat die ID „x““ (the look of a missing value).
  Numbers count as HA counts them: a trigger without an ID is its index among all triggers, those
  of a list of triggers one after the other, disabled ones included. Every chip opens the choice:
  one line per ID with the sentences of its triggers (triggers that share an ID are one line), the
  second line „ID „x““ or, for a trigger without one, „bekommt die ID „Flur Bewegung · on““ (a
  trigger's number that a condition asks for already counts as its ID). Several at once. Below:
  rows for chosen IDs no trigger has („Kein Auslöser hat diese ID“, to take away), and „Andere ID …“
  to type one (YAML, formulas); what still stands in that field counts on "Übernehmen", Enter adds it
  or applies when it is empty, as in the value window (`v-model:typed`). "Übernehmen" writes the
  IDs and gives every picked trigger without one its ID in the same step; "Verwerfen" takes both back. The IDs given flash (`flashElement`).
- **The ID it gets:** HomeAce's form „Name · Wert“ like Fund 18 (`ownTriggerId`), free among every
  trigger ID and every ID a condition asks for, with " 2", " 3" … (`freeTriggerId`). Name: the
  trigger's one entity as its sentence names it (an event entity by its device, `idNameOf`, as Fund
  18 does), else its kind as HA writes it ("time", "sun", "zone" of "zone.entered"). Value, as HA
  writes it: `to` of a state, "above X below Y" of a numeric state (with its decimals; a limit given
  by an entity is left out, `ENTITY_ID` tells them apart), `at` of a time (not a helper's), `event`
  of sun, Home Assistant, zone, calendar and geolocation, `update_type` of a notification,
  `event_type` of an event, the one kind of "Ereignis empfangen", `type` of a device trigger, else
  what follows the domain of a catalog kind; a formula or several values leave it out (then the name
  alone).
- **A formula that reads the ID** (`trigger.id == '0'`; Session 108, finding 7): a picked trigger without
  an ID loses its number, and formulas are never rewritten. The choice says so once such a trigger is
  picked, before "Übernehmen": „Eine Formel liest die ID: dort bleibt „0“ stehen.“, the line the
  trigger's own window has. Its room is kept only in a flow with such a formula.
- **At the moment of the click:** the choice is built from the flow shown when it opens, and what
  follows is worked out again from the flow shown at "Übernehmen" (a change from HA in between
  counts: an ID HA gave meanwhile is not overwritten; the condition then shows the orange chip).
- **Scripts** have no triggers: "Ausgelöst durch" stays as before (the values field). So do steps
  shown without the triggers of their flow (a config without a trigger key: a blueprint place's own
  steps, `laneConfig`), and callers without `FlowTexts.triggerIds` (tests). An automation with an
  empty trigger list shows every ID in orange.
- **Blueprints:** the places in the triggers' sentences read by the ingredient (`isSentence`,
  `recipeDisplayFlow`); an ID an ingredient gives (`id: !input …`) shows as that ingredient's place,
  at the trigger and in a condition that asks for it while no trigger has it (not orange). A
  trigger with such an ID is not offered in the choice, and an "Ausgelöst durch" whose IDs hold one
  is only read in an own blueprint (the ingredient decides). The places count the ID chip
  (`placesIn`).
- **Versions:** the compare lines read a trigger's ID too (`compareLines`), so a renamed ID is a change.

## Moving blocks (0.17.0, Fund 14)

Owner on test2: "eine duplizierte Aktion per drag and drop verschieben … in den anderen Zweig". Dummy 89,
decisions F1, F2, F4 (14.12.).

- **Grab:** every block of an editable flow at its head (`FlowBlock` `pressBlock`, `cursor: grab`), nested
  ones too; a drag starts after 10 px like every drag (`DRAG_START_PX`), so a click on a chip still opens
  its editor. A value chip of an own blueprint that drags itself into the recipe (`pressPlace`) goes
  first: its press is taken before the head's. A place for own steps of an own blueprint moves like a
  step. Not while the description is typed (`InlineNameInput` is no drag source). No finger dragging: on a
  phone "⋮ → Verschieben nach …" (below).
- **Where to:** only lists of the block's own kind in the **same** flow (`dropTargets`, `section` equal):
  actions into "Dann" and every list of actions, conditions into "Und nur wenn" and the conditions of a
  Wenn, an option or Und / Oder, triggers into "Wenn" and the triggers of "Warten bis". Never into
  itself (`isIntoItself`). A block of another flow (another place being filled in) is refused by name
  everywhere else: `DRAG_KIND.block` is in `refusalKeyOf` ("Ein Baustein bleibt in seinem Ablauf"), fill
  tiles say the same.
- **Light and signs** like dropping entities: fitting sections dashed, the list under the pointer solid,
  sections of another kind step back unless a list inside takes the block (then not dimmed, "Passt hier
  nur in die gestrichelten Felder"); lists of another kind than their section that take it dashed
  (`openKeys`). The chip at the pointer says "Loslassen: verschieben nach „Dann“ · <condition>" or in
  grey why not ("Eine Aktion prüft nichts …", "Ein Baustein kann nicht in sich selbst.", "Liegt schon
  hier" right before or after itself). A line (`.flow-insert-line` in `base.css`, window coordinates)
  shows the place between two blocks: before the first block whose middle is below the pointer. The
  dragged block stays pale (`flow-block--lifted`).
- **Folded blocks** open when the drag rests on them (`useFlowFolds.dwellOver`, the same as for
  entities). After the move the blocks around the new place open (`landingListOf` in `follow`), the
  block flashes there.
- **The change** is one `moveTo` (`{ from: { listPath, index }, to: { listPath, index } }`, `to.index` as
  shown before the move). `utils/flow/moveBlock.ts` works out where it lands once it has left its place
  (`landingOf`: a place further down its own list, or a list inside a block further down, moves up by
  one). `applyFlowChange` takes it out and puts it in, the folded blocks go along (`remapFolded`), an
  own blueprint counts it as "verschoben" (`FLOW_OP.moved`). Only the draft changes: "Verwerfen" takes it
  back, no own undo (an editor with a save footer, see layout.md "Undo after a drop"; only "Löschen"
  has one).
- **Without dragging (F1):** the block menu has "Verschieben nach …" below "Nach oben / Nach unten"
  (`useFlowPopover` option `onMoveTo`). A second menu at the same place lists every list of the block's
  kind under "Ans Ende von …": a section by its name ("Abschnitt"), a branch as "Zweig „Dann“" with its
  condition below, like "Wohin genau?"; a list in a folded block says it opens. Its own list and lists
  inside it are grey with the reason. The block goes to the end of the list.
- **Same everywhere:** automations, scripts, the flow of an own blueprint (F4: the head grabs the block,
  a value chip stays its own handle) and the steps of a place while filling in (`SlotLane`, only within
  that place). Where what lives: `composables/dragDrop/useFlowBlockDrop.ts` (zone, signs, line, menu; the place under the pointer and
  its line in `utils/flow/insertPlace.ts`),
  `useFlowDrops.ts` (one drop place for entities and blocks of a flow).

## Copy and delete at the row

Owner, 19.12.2026 (0.17.1): copying and deleting took two clicks, through the ⋮.

- **The buttons** (`FlowBlockButtons.vue`): copy and trash before the ⋮, on hover and keyboard focus
  like the ⋮. They are the lines "Duplizieren" and "Löschen" of the ⋮ (`useBlockMenu.buttonsOf`,
  handed down as `FLOW_EDITING.blockButtons`): a line that is missing or grey there (a place of a
  blueprint has no "Duplizieren") is missing or grey here. No buttons where the flow is only read.
- **One rule for the whole flow:** copy from 800 px of the flow's own width (`container: flow` on
  `.flow-view`, not the window: the column is narrower), below that only the trash. Per row the
  buttons would come and go from block to block. Touch: only the ⋮, two small buttons side by side
  are no target for a finger.
- **Own blueprint:** what goes along ("Damit fällt auch „Lampe“ weg.") is said on the trash before the
  click, as its tooltip and label. It is worked out once the pointer or the focus is there
  (`hasNote`): it looks through the whole recipe.
- **"„Licht Küche“ gelöscht" with "Rückgängig"** (`flowUndoStore`), after a block, an option or "Sonst"
  went, by the trash or the ⋮, in the flow editor, an own blueprint and a place for own steps. The name
  (0.17.2, before only "Gelöscht") is the one at the pointer while dragging (`useBlockName`: the block's
  description, else its title with its values, without what is still missing), for a branch its label; it
  travels in the change (`name` of `remove` and of the `set` that takes "Sonst"). In one line and at most
  60 letters (`shortName`). Every owner of a
  flow tells the store **every** change with `changed`, before the folded blocks follow it
  (`FlowView` sends the change to its owner first, then `folds.follow`). "Sonst" is a `set` to
  `undefined`; `isBranch` tells it from a value that goes.
- **It never takes back later work:** nothing changed since, the flow is exactly the one before
  (nothing is left unsaved). Else the part alone goes back (change type `putBack`), at the place that
  followed every change meanwhile (`followPart`): other blocks moved, copied, deleted or put back, its
  own surroundings moved. Two blocks deleted side by side come back in their order, whichever goes
  first. Its folds come back with it, in an own blueprint the ingredients too.
- **When it does not go cleanly, nothing changes** and the message says so ("Geht nicht mehr
  rückgängig: …", `flow.undo.tooLate`): what was around it is gone too, a new "Sonst" with steps
  stands there, a trigger ID it asks for has another name by now, HA has another version of the flow;
  own blueprint: one of its ingredients was made fixed or its key is taken, a place was made or undone.
- **The offer ends** once HA **has** saved what was deleted, with "Verwerfen" and with a deleted entry
  (`drop`, with the flow's places `<flow>#<place>`). Whoever saves calls `send` at the start and `saved`
  or `failed` with the answer (`useFlowDrafts.send`, `draftsStore.sendBlueprintValues`,
  `ownBlueprintStore.save`; 0.17.1, counter-review finding 5: it ended at the start before, so a refused
  save took it along). Refused, it is there again, also when its message went while HA took its time. Used
  while HA saves, the part is back as the next change against the saved version; the save line of an own
  blueprint calls it added (`OwnDraft.sending`, `settleOwn`). What is deleted while it is being saved
  keeps its "Rückgängig" over the save. An own blueprint also ends it where its draft starts over or goes,
  in `ownBlueprintStore.endUndo` ("Verwerfen", "Version N zurückholen", a deleted blueprint, the page of
  a new one closed), also from another page (review finding 3). A new way to end or replace a draft calls
  it. Click cases 110, 116, 118. It lives in a store, so it works from another tab or entry; only a
  place's steps end with their page, their values live there.
- **A new change type** needs its case in `followPart`, next to `remapFoldedAfter`.

## Related

- Showing a run on the blocks ("Im Ablauf zeigen"): [run-history.md](run-history.md).
- Endpoints: [../api.md](../api.md) (editor and flows sections).
