# Blueprints and recipes ("Rezept")

HomeAce reads HA blueprints (automation and script), shows them as a recipe ("Rezept"): ingredients
("Zutaten") the user fills in, and a flow whose places are named by the ingredient. From a recipe it
writes a blueprint again, or fills it in to an automation or script. A recipe also comes from an
existing automation ("Blueprint daraus machen").

**Status: in the 0.17.0 Preview (Stable planned as 0.17.0).** The core lives in `core/blueprints/` (reader, gate, recipe, form model, room
presets, formulas, "Je nachdem", YAML writer, dry-run interface); the backend lists, reads, checks, imports,
writes and deletes blueprints ([api.md](../api.md#blueprints-apiblueprints)). In the UI: the navigation node
"Blueprints" with the list, a blueprint as recipe card and flow, filling one in and changing the values of a
finished flow (A1–A4), "Blueprint holen" from a link, a file or a text (A5), "Blueprint daraus machen" and
editing an own blueprint with its flow and mode (B, E, E2), "Automation auf die Blueprint umstellen" right after
B, "Je nachdem" with "Ausprobieren" (D1), own steps in places and YAML fields, the versions of own blueprints
with frozen copies (E3 a–d), "Teilen" with the card "Identität", and deleting a blueprint nothing uses. The
sections below describe each part. Not yet (0.17.x and later, see the roadmap in internals): new features picked
one by one and a target version when switching, versions of imported blueprints (pool #22), device blocks turned
into entity blocks when making a blueprint, helpers for durations, "Ansehen, was sich ändert" before replacing a
blueprint.

## Words

| Word | Meaning | In code |
| --- | --- | --- |
| Blueprint | HA's file: `blueprint:` header with inputs, then the automation or script with `!input name` | `BlueprintModel` |
| Recipe | HomeAce's form of it: ingredients + flow, no bridges | `Recipe` |
| Ingredient | One input: key, name, selector, required or optional (with default), section | `Ingredient` |
| Place | Where an input sits in the flow: a value, a whole list (own steps), or a variable. The word has two sizes: a place in the flow (any of these) and, in the UI, "Platz für eigene Schritte" = a slot; text says "slot" for the second | `InputPlace`, `RecipePlace` |
| Bridge | `variables: { lux: !input lux }`: how a formula reads an input | `IngredientBridge`, `Bridge` |
| Slot | A place for own steps (`action`, `condition`, `trigger` selector) | `FIELD_KIND.slot` |
| Thing | Something of the home: entity, device, area, target, floor, label; never "fest" | `THING_SELECTORS` |
| Fixed | A value of an own blueprint that is no ingredient any more: written into the flow ("fest"); it comes back as the same ingredient (key, name, words) when a place opens again | `Fixed` in `ownBlueprintStore.ts`, `FixedTile.vue`, `ownPlaces.ts` |
| Fill (filling in) | Making an automation or script from a blueprint: the user gives every ingredient a value, HomeAce saves the flow with `use_blueprint` | `blueprintFillStore`, `BlueprintFill.vue` |
| Own draft | The unsaved work on an own blueprint (new, or made from an automation, or a next version): the recipe plus what the user changed; shows the yellow dot like every unsaved work | `OwnDraft` in `ownBlueprintStore.ts` |
| Card, tile, window | The recipe page is a card (`RecipeCard`) with groups of tiles; a tile (`RecipeTile`) is one ingredient, a fixed one is a `FixedTile`; its window (`IngredientWindow`) opens from the tile and holds its settings | `RecipeCard`, `RecipeTile`, `FixedTile`, `IngredientWindow` |
| Lane | The small flow of own steps inside a slot block of the recipe's flow; it has its own editing scope | `SlotLane`, `slotLanes.ts` |
| Marked | The tile (or place) the page currently points at: its places in the flow light up and the list column shows what fits (`marked` is the key) | `marked` in `blueprintFillStore`, `recipeMarks.ts` |
| Conditional ("Je nachdem") | A value that depends on a condition, written as a template: cases with a value each and a fallback; edited in its own dialog, tried out with "Ausprobieren" | `core/blueprints/form/conditional.ts`, `ConditionalDialog.vue` |

Markers in code comments, so a comment without a link still has a place to look it up:

- **Fund N, Demo-Fund N, 0.17-Fund N**: a finding of the owner's test rounds for 0.17 (numbered in
  the order they came; the full list is kept in the maintainer's notes).
  The sections below name the ones that shaped a behaviour (e.g. Fund 15: places for own steps, Fund 21:
  the list for a place, Fund 26: a place without a lane).
- **R36-N**: a finding of the review in Session 36 (e.g. R36-7: a helper in place of a value is a thing, see
  "Rules").
- **probe N**: a lab probe against a real Home Assistant (`scripts/ha-check` and the maintainer's click probes);
  probe15 is the one that showed HA renders the short "Je nachdem" formula and a variable bridge
  correctly (HA 2026.12.0b3).
- **way A / B / C** (`ownEdit.ts`): the three ways to make a place for own steps: A adds an empty
  one, B takes steps out of the flow and leaves it empty, C takes them out and keeps them as its
  default.

## Where what lives

Folders (0.17): `core/blueprints/` has `import/` (what comes from outside: format, gate, reader, selectors, visibility, formulas, flow actions, "Schau drauf"), `form/` (the filled-in form: form model, presets, "Je nachdem", value modes, fill-in, dry run) and `recipe/` (the recipe and what edits or shares it: recipe, own edits, identity, private bits, adopt, YAML writer). `components/blueprints/` keeps the pages and dialogs of the list on top and has `recipe/`, `fill/`, `conditional/`, `versions/`, `own/`, `import/`.

| What | File |
| --- | --- |
| Types, codes, limits, allow-lists (header, input, section, body keys per domain) | `core/blueprints/import/blueprintFormat.ts` |
| Gate ("Türsteher"): size, fresh copy, schema, undefined inputs | `core/blueprints/import/gate.ts` |
| `visible` of inputs and sections (HA 2026.11): schema, combining, which inputs HA hides | `core/blueprints/import/visibility.ts` |
| Reader: tree → model (inputs flat with section, places, formulas, unused, undefined) | `core/blueprints/import/readBlueprint.ts` |
| Selector → field kind, thing filters (new `filter:` and old fields), matching against facts | `core/blueprints/import/selectors.ts` |
| A group counts as what all its members are (0.17.3): the device class a filter asks for (`classFits`), what the members do to a group's fit (`groupFitOf`: `byMembers`, `notAll`, `noMembers`, `open`), the check of a set value (`entityPasses`) | `core/blueprints/import/groupClasses.ts`, `core/blueprints/import/groupFit.ts`; the members' classes per group: `backend/src/groups/group-classes.ts` (`groupClassesOf`), handed out as `memberClasses` by `lookups/entity-options.ts` and `lookups/home-facts.ts`; when they are read again: `backend/src/live/live-events.ts` (`changesGroupClasses`), `composables/useLiveUpdates.ts`, `stores/groupDraftsStore.ts` (`sendEdit`); the quiet sentences of the fill list: `utils/blueprints/groupNotes.ts` |
| Recipe: from blueprint / automation, back to a blueprint tree, fill in, make / fix ingredients, things in a flow | `core/blueprints/recipe/recipe.ts` |
| Where HA reads an entity ID in place of a value (`at`, `above`, `state` of an input helper, …) | `core/blueprints/form/entityValues.ts` |
| Fill in like HA's `blueprint/substitute` (values, defaults, own keys on top) | `core/blueprints/form/substitute.ts` |
| Formulas: variables a template reads, quoted entity → variable, bridges | `core/blueprints/import/formulas.ts` |
| The order of `variables` and `trigger_variables` as the author had it (0.18, Fund 177) | `core/blueprints/import/variableOrder.ts` (`Recipe.variableOrder`) |
| Which value kinds a place takes (fixed / helper entity / formula) | `core/blueprints/form/valueModes.ts` |
| Form model: groups, states, value problems | `core/blueprints/form/formModel.ts` |
| Presets for a room, "Vorlage mit diesem Raum öffnen" (`openWithArea`) | `core/blueprints/form/prefill.ts` |
| "Je nachdem" as one formula, the dialog's five kinds of sentence, reading its own formula back, "Ausprobieren" through the dry run | `core/blueprints/form/conditional.ts` |
| Dry run of a blueprint automation; request for "Ergebnis jetzt" | `core/blueprints/form/blueprintDryRun.ts` |
| YAML writer (no dependency); characters HA must never get raw (`HA_UNSAFE_TEXT`) | `core/blueprints/recipe/yamlWriter.ts` |
| Actions a blueprint calls (flow and defaults), powerful ones marked (for "Schau drauf") | `core/blueprints/import/flowActions.ts` |
| The lines of "Schau drauf" (webhook, locks, alarm, doors, "all", powerful actions, formulas) and what a new version brings | `core/blueprints/import/haveALook.ts` |
| Coverage of field kinds | `core/blueprints/import/coverage.ts` |
| HA versions compared (`homeassistant: min_version` against the running HA; release, beta, rc, dev; unreadable compares to nothing) | `core/blueprints/import/haVersion.ts` (`compareHaVersions`, `needsNewerHa`) |
| Own blueprint edits: fixed / optional / required, open and fix places, unused ingredients drop out | `core/blueprints/recipe/ownEdit.ts` |
| Places for own steps in an own blueprint (0.17-Fund 15): make one from steps, add an empty one, back to fixed steps | `core/blueprints/recipe/ownEdit.ts` (`makeSlot`, `unmakeSlot`, `slotKeyOfStep`), `core/blueprints/recipe/placeSteps.ts` (`listOfSteps`: the steps of a value or default, `slotLockOf`: steps that would run differently, `withValues`), `stores/ownBlueprintStore.ts` (`makeSlotAt`, `unmakeSlotAt`), `utils/blueprints/slotValues.ts` (the steps an automation keeps in a new place, bridges of leaving ingredients as a `variables` step), `composables/blueprints/useOwnSlots.ts` (the second question, back to fixed steps, "+ Aktion"), `composables/blueprints/useSlotStepOptions.ts` (the menu lines of a step, grey with the reason), `utils/blueprints/slotNames.ts` (name from the branch), `composables/blueprints/useStepWords.ts` (step titles in texts) |
| Before switching a flow onto its blueprint: same flow with these values? | `core/blueprints/recipe/adopt.ts` |
| Sharing: what is personal ("Bevor es rausgeht"), the text that goes out, its file name | `core/blueprints/recipe/privateBits.ts` (kinds and places in `privateBit.ts`, a value by its place in the flow in `privateValues.ts`, names that say "secret" in the app's languages in `secretName.ts`, the items of a list and the fixed texts of a formula under such a name in `hiddenSecrets.ts`, texts in `privateText.ts`, defaults and options of ingredients in `privateIngredients.ts`, contacts, notify services, entity domains in `privateContacts.ts`), `core/blueprints/recipe/share.ts`; the icon per kind and the words for the place in `utils/blueprints/shareBits.ts` |
| The source link as kept (`source_url`): http(s), without user, password, query, fragment; one rule for link, text, file and own blueprints | `core/blueprints/import/sourceUrl.ts` (`storedSourceUrl`) |
| The card "Identität": limits, the source link as stored (http or https, the rule above) | `core/blueprints/recipe/identity.ts` |
| HA check probes: save, overwrite, frozen copy | `scripts/ha-check/checks-blueprints.mjs` |
| Backend: list, read, check, import, delete | `backend/src/blueprints/blueprints.service.ts`, `blueprints.controller.ts` |
| Backend: YAML reader with HA's rules, only `!input` | `backend/src/blueprints/check/ha-yaml.ts` |
| Backend: keys that are no text for HA (`0: 5`), written again as they stand; keys twice (0.18, Fund 177) | `backend/src/blueprints/check/exact-keys.ts` |
| Backend: the whole check of a text, recipe or tree (reader → gate → recipe → written → read back) | `backend/src/blueprints/check/blueprint-check.ts` |
| Backend: the check in a worker with time and memory limits, at most two at once per lane | `check/run-in-worker.ts`, `check/blueprint-check.worker.ts`, `check/blueprint-checker.service.ts` |
| Backend: a value typed as YAML (`POST …/yaml-value`), read in the same worker | `checkYamlValue` in `check/blueprint-check.ts`, `BlueprintCheckerService.checkYamlValue` |
| Backend: list rows, reading an installed blueprint through markers | `backend/src/blueprints/blueprint-read.ts` |
| Backend: further marker rounds for inputs HA hides by `visible` | `backend/src/blueprints/marker-rounds.ts` |
| Backend: paths HomeAce writes (import, own, frozen copy, free name) | `backend/src/blueprints/blueprint-paths.ts` |
| Backend: make a flow from a blueprint, change its values (A3, A4) | `backend/src/blueprints/blueprint-flows.service.ts`, `blueprint-flows.controller.ts` |
| Backend: values from the browser → fresh plain copy within limits | `backend/src/blueprints/blueprint-values.ts` |
| Backend: the shape of a body counted before it is parsed (depth, values, keys per object) | `backend/src/blueprints/blueprint-body-shape.ts`, `backend/src/common/utils/json-shape.ts` |
| Backend: read and save `use_blueprint` of a stored flow | `EditorService.getBlueprintUse`, `saveBlueprintInput` (`backend/src/editor/editor.service.ts`) |
| Backend: own blueprints, versions, frozen copies, moving forward (B, E3) | `backend/src/blueprints/own/own-blueprints.service.ts`, `own-blueprints.controller.ts` |
| Backend: version rules (numbers, limit, which file holds which) | `backend/src/blueprints/own/own-history.ts` |
| Backend: which version a list row's file is (`version` on `GET /api/blueprints`, check-up "behind") | `backend/src/blueprints/own/own-version-marks.ts` |
| Backend: the history of a main file at the first look; frozen copies found without one (Fund 118) | `backend/src/blueprints/own/own-main-history.ts`, finding them `own/found-copy.ts` (`rebuiltHistory` marks `isTimeUnknown`, Fund 119; the row of the tab `own/own-version-row.ts`), which history a file belongs to `own/history-of-file.ts` |
| Backend: automations on older versions against the newest (`GET …/own/behind`) | `OwnBlueprintsService.behind` |
| Backend: which flows run right now (`POST …/flows/running`, HA's `current`, a script `on`) | `EditorService.runningOf` |
| Backend: name and note of a frozen copy per language, and back (`unfrozenTexts`) | `backend/src/blueprints/own/frozen-copy.ts` |
| Backend: versions stored, one gzipped file per own blueprint | `backend/src/blueprints/repositories/own-history.repository.ts` (the interface), `file-own-history.repository.ts` (file names, broken files kept aside: `own-history-files.ts`; the demo's in `memory-own-history.repository.ts`), "Versionsgeschichte neu beginnen" in `own/own-history-restart.service.ts` |
| Backend: move a flow onto another blueprint file (three saves) | `EditorService.moveToBlueprint` |
| Backend: switch a plain flow onto an own blueprint (check, three saves) | `OwnBlueprintsService.adoptFlow`, `EditorService.adoptBlueprint` |
| Backend: home facts for `buildForm`, device list | `backend/src/lookups/home-facts.ts`, `home-facts.service.ts`, `devices.controller.ts` |
| Backend: flows that stand still because of their blueprint (missing, broken, unfinished, asks more, refused; on but never starting, `fixedOnly`, 0.17.3); flows disabled in HA, which HA does not name as users (Fund 85 b) | `backend/src/blueprints/stand-still.ts`, `stand-still-why.ts` (which of them when the file is fine), `stand-still.service.ts`, `disabled-flows.ts`; used by `GET /api/blueprints` (`stand-still-rows.ts`), `usersOn` and the check-up (standing still only) |
| Backend: whether HA would load a flow, and why not (0.17.2) | `flow-check.service.ts`, what HA does not check `trigger-variables.ts`; for everyone on an own blueprint `own/own-users.ts`; moving those that stay, all or none `own/own-switch.ts`; the frozen copies `own/own-copies.service.ts` |
| Demo: blueprint files and HA's `blueprint/*` answers | `backend/src/demo/demo-blueprints.ts`, `demo/fake-ha/blueprints.ts` (also: a blueprint flow is refused without a required value and handed out filled in, like HA) |

**Frontend** (package 3):

| What | File |
| --- | --- |
| Endpoints and types | `frontend/src/services/blueprintsService.ts` |
| The list, the open blueprint, each one read once, "Aus Blueprint: …" and back | `stores/blueprintsStore.ts` |
| List rows in groups (not usable, own, imported, HA's), source host | `utils/blueprints/blueprintList.ts` |
| Navigation node, list column, detail with tabs, "Benutzt von" | `CategoryTree.vue`, `components/blueprints/BlueprintList.vue`, `BlueprintDetail.vue`, `BlueprintUsers.vue` |
| Recipe as one page: card (need / plug / settings) and the app's flow view | `components/blueprints/RecipeView.vue`, `RecipeCard.vue`, `RecipeTile.vue`, `IngredientWindow.vue` |
| The flow with places: `!input` → marker → chips, formulas, slot blocks | `utils/blueprints/recipeFlow.ts` (there and back in `markedFlow.ts`, what is a target in `targetSpots.ts`, markers in `inputMarks.ts`), `composables/blueprints/useRecipeFlow.ts`, `recipeMarks.ts`, `FlowBlock.vue` (places: `FlowBlockSlot.vue`, `FlowBlockChips.vue`) |
| Filling in (A3): form state, suggestions per area, the cards "Identität" (name, icon, labels) and "Ort" (folder, area) and the row "Gleich einschalten" (0.17-Fund 1, `FormSection`), create | `stores/blueprintFillStore.ts` (the fields change only through its actions `setName`, `setIcon`, `setCategoryPath`, `setIsOn`, `setArea`, `setValue`; typed YAML texts in `composables/blueprints/useYamlTexts.ts`, thing names in `useFillNames.ts`), `components/blueprints/BlueprintFill.vue` |
| A tile's words for a thing ("ein Bewegungsmelder"; domain and device class → `blueprints.thing.*`; a field of several by their shared domain → `blueprints.things.*`, "Lampen", R36-9) | `utils/blueprints/ingredientText.ts` (`thingWordKey`, `thingListKey`) |
| Navigation counts of what fits while a thing or a helper value is marked | `fitCountsFor`, `helperFitCountsFor` in `fillCandidates.ts`; a target with its areas and devices `thingFitCountsFor` in `targetCandidates.ts` (0.17.3, Fund 59); used by `useNavNarrowing` for `StudioNav.vue` |
| "Alle" and "Geändert" (large blueprint, finished entry; 0.17-Fund 42): the two buttons, which one it starts on, the search, kept tiles, the line "Nichts geändert …" in a group with nothing changed; what counts as changed | `RecipeCard.vue` with `composables/blueprints/useCardNarrowing.ts`, `CardNarrowSwitch.vue` (the app's `SegmentedControl`), `CardNothingChanged.vue`; `isMine` from `composables/blueprints/useValueTiles.ts`, used by `BlueprintValuesView.vue` |
| The ingredients as rows of the list column while filling in with nothing marked (0.17-Fund 41): groups and order of the card, state per row, a click marks | `components/blueprints/fill/FillIngredientList.vue` (in `BlueprintFillList.vue`); the scope and its line under the search in `composables/blueprints/useFillScope.ts` |
| A helper in place of a value: which helpers, ID or formula, read back | `utils/blueprints/helperValues.ts` (on `valueModesAt`) |
| Dragging a row of the fill list onto a tile (0.17-Fund 2): what a drop does or why not, the tile zones and their light; made by `RecipeView` while filling in (A3) and changing values (A4) | `utils/blueprints/tileDrop.ts`, `composables/blueprints/useFillTileDrop.ts` (also the values of a finished entry, Fund 47), `FillListRow.vue` (press), `RecipeCard.vue` (`tileZoneOf`) |
| The tile of a place for own steps as a drop area (0.17.0, Fund 26): its answer (the place's test, `slotTileAnswer`), its sign and its drop handed to the place; whether a place is a lane at all; the drop goes in at the tile and the page stays (Fund 36) | `utils/blueprints/slotLanes.ts` (`hasLaneIn`, `RecipePlace.isLane`), `utils/blueprints/slotTileDrop.ts`, `composables/blueprints/useSlotTileDrop.ts` (in `useFillTileDrop`; the drop goes to `appendAtTile` of the fill store), `components/blueprints/recipe/SlotTileChoices.vue` (in every place tile while filling in: the place's choices at the tile, its value through `useLaneFlow`, `useEntityChoices.appendTo`); which choice goes in without a menu: `directChoiceOf` in `utils/flow/entityChoices.ts` |
| Dragging a blueprint onto a folder of the navigation (0.17-Fund 4): fill in, landing there | `BlueprintList.vue` (press), `CategoryTreeRow.vue` (`blueprint` of `useEntryDropTarget`), `composables/blueprints/useFillFrom.ts` |
| The folder of scripts, scenes and helpers in the fill list (0.17.1, Fund 54): the entity list carries the folder of the entries list, not the backend's (it reads the scope of plain entities only); the list and the navigation counts read `lookups.entitiesWithFolders` | `utils/entries/entryFolders.ts` (`withEntryFolders`), `stores/lookupsStore.ts`, `StudioNav.vue`, `BlueprintFillList.vue` |
| The rows of the fill list (0.17.1, Fund 52): the same face as the normal list (`ThingFace`): an entry with its kind's tile and "Skript · Bereich", an entity with its grey tile, "Gerät · Bereich" and its state on the right, a device "Gerät · Bereich", an area of a target "Bereich" (0.17.3, Fund 59), a helper for a value with what it holds on the right; the ID only with technical details, or when another active entity has the same full name (0.17.3, `lookupsStore.doubleNameIds`; the value on a tile stays the name alone); a drag handle on the right, no tick box, ⋮, pencil, switch or play | `components/blueprints/fill/FillListRow.vue`, `components/common/ThingFace.vue`; guard: click case 114 |
| A long fill list (0.17-Fund 5, order 0.17.1 Fund 53): groups from the inside out by the view of the navigation, foldable heads, sorted first and cut to 150 after; the filter line under the search (Fund 7) | `utils/blueprints/fillOrder.ts` (`orderFillRows`, `limitGroups`, `startingHome`), `composables/blueprints/useFillHome.ts`, `FillGroupedRows.vue`, `FillLooseRows.vue`, `composables/entryList/useGroupFolds.ts`, `LONG_FILL_LIST` in `fillCandidates.ts`; guard: click case 113 |
| "Formel …" while filling in (0.18, Fund 161): where it is offered, what counts as a formula, what a typed text becomes | `utils/blueprints/formulaValues.ts` (on `ingredientModes`), `composables/blueprints/useFillFormula.ts` (the tile), `stores/fillFormulaStore.ts` (which ingredient, what the window hangs at), `components/blueprints/fill/FillFormulaWindow.vue` (the flow's `ChipEditorPopover`; beside the "Je nachdem" dialog in `FillValueDialogs.vue`) |
| What that window knows about the places: what an outage does there, which names only a run knows | `utils/blueprints/formulaUse.ts` |
| The rows "Je nachdem …" and "Formel …" of the list column, and the sentence where HA takes no formula | `components/blueprints/fill/FillValueRows.vue` |
| A tile's value HA works out (helper, "Je nachdem", formula) with its "×" | `components/blueprints/fill/FillWorkedOut.vue` |
| A tile's input (number, switch, text, time, duration; things and choices from the list) | `components/blueprints/fill/FillValue.vue`; a duration in words (0.17.3, Fund 76), a text over several lines and a formula (0.18, Fund 179) with the flow's window behind a click: `components/blueprints/fill/FillWindowValue.vue`, which way a value takes in `composables/blueprints/useFillDuration.ts` and `useFillLongText.ts` |
| The jump from a tile to its place and back (Fund 25): a click on a tile only marks it (the places light up, the flow does not move); the corner symbol "Zur Stelle" (`blueprints.share.toStep`, `mdi-crosshairs-gps`; narrow: its own area, a fifth of the tile, at least 44 px, a line between) jumps to the first place, every time, also twice in a row on the same tile, and closes a tile window; an ingredient without a place has no symbol. Which place is current (▲ ▼), the folded steps around it and a fully folded "Ablauf" open with every jump and stay open (0.17.1, Fund 46), the scrolling | `components/blueprints/TileJump.vue` (the symbol, in `RecipeTile.vue`; the tile is a `div role="button"` so the symbol is no button in a button), `composables/blueprints/useRecipeTiles.ts` (what a click on a tile or place does; `TILE_PLACES` in `recipeMarks.ts` tells a tile whether it has a place and jumps), `composables/blueprints/useRecipeShow.ts` (asks for the place by the key just clicked: `marked` is the page's model and still holds the old key in that moment; opens the way with `openAround` before it scrolls), `utils/scrollToPlace.ts` |
| The section "Ablauf · n Schritte" while filling in (over 40 steps it starts folded): "Zur Stelle" opens it and the jump follows. It stays open after "Zurück zur Liste", × at "Passt zu" and a click on another tile, so the page does not jump up (0.17.1, Fund 46; until 0.17.0 it folded again), also over a change of the tab, until the user folds it or another page opens. Nothing is kept: the next time it starts by the rule of 40 steps, decided once per page, so a flow that grows meanwhile does not fold | `composables/blueprints/useFlowSection.ts` (`RecipeView`), the state in `stores/flowFoldsStore.ts`, its end in `composables/studio/useDetailLeaving.ts`; see [flow-editor.md](flow-editor.md#folding-and-descriptions-0170-funde-16-and-17) |
| Own steps in a place (point 6): the lane inside the slot block, its own editing scope | `components/blueprints/SlotLane.vue` (its small flow, page ids and new steps in `composables/blueprints/useLaneFlow.ts`; handed to `FlowBlock` through `RECIPE_MARKS.slotLane`, values through `SLOT_STEPS` from `RecipeView`), `utils/blueprints/slotSteps.ts` |
| A YAML field (point 6): text in the `CodeEditor`, check through the backend, what holds saving back | `components/blueprints/FillYamlField.vue` (in `BlueprintFillList`), `yamlTexts` / `yamlOpen` in `stores/blueprintFillStore.ts`; the editor: [layout.md → Consistency](../ui/layout.md#consistency) |
| "Je nachdem" (D1): where it is offered, start rows, demo values, the try-out row | `utils/blueprints/conditionalValues.ts` |
| "Je nachdem" dialog: rows with "⋮", "Sonst", "Ausprobieren"; which ingredient it is open for | `ConditionalDialog.vue`, `ConditionalRow.vue`, `ConditionalValueInput.vue`, `ConditionalTryOut.vue`, `stores/conditionalStore.ts`, rows, menu and what is open in `composables/blueprints/useConditionalDraft.ts`, `useConditionalPopover.ts`, `useConditionalRequired.ts` (mounted in `BlueprintFill` and `BlueprintValuesView`; opened by the list row and the tile) |
| The list column "Passt zu: …" (A3 and A4), narrowed by the navigation; for a place for own steps: what becomes a step, click = end of the place, drag into it (Fund 21); a place without a lane says so (Fund 26) | `BlueprintFillList.vue` (what it offers, what is ticked and what a click does in `composables/blueprints/useFillPick.ts`, 0.17.3; with `FillListHelp.vue`: what the field asks for, its description and that groups are listed by their members; `FillOthersNote.vue`: the heading "Passt eigentlich nicht", its reason and why a group is there), `composables/blueprints/useSlotList.ts`, `FillListRow.vue` (`blockedWhy`), `utils/blueprints/fillCandidates.ts` (`stepCandidatesFor`), `utils/blueprints/fillFit.ts` (fits, the same domain otherwise, another domain: 0.18; `split`), `FillOthersRows.vue` ("Passt eigentlich nicht" on request), `composables/blueprints/useOtherKindNote.ts` (the line for a search that found only another domain), `stores/blueprintFillStore.ts` (`registerSlotEnd`, `registerTileEnd`, `appendToSlot`, `appendAtTile`, kept in `utils/blueprints/slotEnds.ts`: the lane first, the tile while the flow is folded, Fund 37), `SlotLane.vue`, `useFlowEntityDrop.ts` (`appendTo`, from `composables/dragDrop/useEntityChoices.ts`) |
| Value shapes (single, list), home facts | `utils/blueprints/fillValues.ts` |
| The value of a target: one more or one less entity, device or area, its words (0.17.1; devices and areas 0.17.3, Fund 59) | `utils/blueprints/targetValue.ts` (`targetWith`, `targetWithout` by key; `targetRestOf`: what has no row); the rows of areas and devices, what fits and what a drop takes in `utils/blueprints/targetCandidates.ts`; the line naming the rest `composables/blueprints/useTargetRest.ts`; the words in every tile and place through `composables/blueprints/useThingText.ts`; a tile shows two names and "+ n", its hover hint (`title`, the same one as for every other tile text) names all of them, "ohne …" too, at most 20 per list then "+ n" (0.17.3, Fund 60: `thingText` with `isFull`, `FillValue`); what counts as empty: core `isEmptyFor` (`import/selectors.ts`), for all values at once `withoutEmptyValues` beside it |
| The options of a `select`, one or several (`multiple: true`, 0.18, Fund 176) | the rows `components/blueprints/fill/FillSelectRows.vue`; what a click makes, what is ticked, stored values the blueprint does not offer and the words of the tile `utils/blueprints/selectValues.ts` |
| Changing values (A4): the flow tab, drafts per entry | `components/blueprints/BlueprintValuesView.vue` (tile texts in `useValueTiles.ts`; the value in a place of the flow in `usePlaceText.ts`, shared with filling in), `EntryFlowTab.vue`, `draftsStore.blueprintValues` (what is changed while the values are saved stays a draft: `sendBlueprintValues`) |
| A run shown on the blueprint's flow of an entry ("Im Ablauf zeigen", 0.17.3 Fund 55): fixed blocks take their state, places none, the bar says what stays open | `composables/flow/useBlueprintRun.ts`, `utils/runs/blueprintRunStates.ts`; rule and measurement in [run-history.md](run-history.md#a-run-on-a-blueprints-flow-0173-fund-55) |
| "Blueprint holen" (A5): "Import Blueprint" link unpacked (`unpackImportLink`), link → raw file, fetch with limits, file read | `utils/blueprints/fetchBlueprint.ts` |
| A5 steps (start, checking, refused, preview), save new / copy / replace | `stores/blueprintImportStore.ts` (`setInput` for the box), `components/blueprints/BlueprintImport.vue` (button in `BlueprintList.vue`; the lines of "Schau drauf" through `composables/blueprints/useLookText.ts`; the replace dialog `import/ImportReplaceDialog.vue` with `services/blueprintImportService.ts`, backend `import-replace.service.ts`) |
| The source link in the import preview (0.17.0): one calm line like "Gibt es schon" when `storedSourceUrl` drops a user, password, query or fragment ("Als Quelle gespeichert: {url} (ohne Benutzer, Query und Fragment)", one fixed wording) or keeps none (over 2000 characters, not http(s): "Kein Quell-Link gespeichert"). Nothing for a link kept as given. The link is plain text; the dropped part is never shown (it may be a token). The given link is the typed link, or the `source_url` of a pasted text or file (`rawSourceUrlIn`, read from the text as typed); the stored form always comes from the core rule | `components/blueprints/ImportSourceNote.vue`, `utils/blueprints/sourceNote.ts`, `sourceRaw` in `stores/blueprintImportStore.ts`; the reserved-folder note moved to `ImportReservedNote.vue` to keep `BlueprintImport.vue` from growing |
| Texts without HTML tags in the import preview (review 16.12., finding 13 v2): one calm line like "Gibt es schon" ("Ohne HTML-Tags.") when names or descriptions of the blueprint, its inputs or sections lost a real tag (`stripTags`, see the gate below): how many, and the first as it was and as it is taken ("Zum Beispiel wird „Lux < 30 <b>und</b> mehr“ zu „Lux < 30 und mehr“."), both as plain text, one line of at most 120 characters. Values like a default are no texts | `core/blueprints/import/cutTexts.ts` (`cutTextsOf`, `text.cut` of the gate), `components/blueprints/import/ImportCutNote.vue`; "Gibt es schon" moved to `ImportExistsNote.vue` to keep `BlueprintImport.vue` from growing |
| Typed names without HTML tags (finding 13 v2): name, explanation and author of an own blueprint (`OwnIdentityCard`, hint under the field) and the name and explanation of an ingredient (`IngredientWords` in its window, the hint line of `IngredientWindow` as a warning) say "Wird ohne HTML-Tags gespeichert: „…“" while a real tag is typed; the server drops it with the same rule on saving | `composables/blueprints/useTagHint.ts` |
| Why a text was refused, in one sentence (an unknown key by name and input) | `utils/blueprints/gateProblemText.ts` |
| "Braucht eine neuere Home Assistant." (0.17.0, Fund 27): in the import preview and above "In HA anlegen" while filling in; HA's version from the editor's catalog (`haVersion`) | `components/blueprints/import/NewerHaNote.vue` (in `BlueprintImport.vue`, `BlueprintFill.vue`) |
| "Nur sichtbar, wenn …" of an ingredient (`visible`), in the tile's window | `utils/blueprints/visibleText.ts`, `IngredientWindow.vue` |
| Drafts of own blueprints (B new, E existing): modes, words, flow changes, save, switch over | `stores/ownBlueprintStore.ts` |
| B page ("Blueprint daraus machen"): name, recipe, save line, then "umstellen" | `components/blueprints/own/OwnBlueprintNew.vue` (opened from `EntryDetailHeader.vue` and the entry's context menu, shown by `StudioDetail.vue`); the context menu goes through `composables/blueprints/useOwnStart.ts`, its question is `own/OwnStartDialog.vue` (in `BlueprintDialogs.vue`, mounted in `StudioDialogs.vue`); switching over and the save line's note about it: `composables/blueprints/useOwnAdopt.ts` |
| The order of the ingredients (Fund 22): tiles dragged within their group, "Nach vorne / Nach hinten" in a tile's menu | `useRecipePlaces.ts` (zones per group, line, menu), `RecipeCard.vue` (`data-reorder-group`), `utils/blueprints/tileOrder.ts` (place under the pointer, the move), `core/blueprints/recipe/ownEdit.ts` (`moveIngredient`), `ownBlueprintStore.moveTile` |
| Editing on the recipe page: drag zones, "Fest eingestellt", window with mode switch, context menu on places | `RecipeView.vue` with `composables/blueprints/useRecipePlaces.ts` (modes, dragging, context menu) and `useRecipeFlowEdit.ts` (flow editor: changes, "Welche Zutat?", "Wert ändern"), `RecipeCard.vue`, `FixedTile.vue`, `IngredientWindow.vue`, `composables/blueprints/placeMenu.ts`. What is changed in the window goes to the place it shows (`windowId`), never to what is marked by then; name and explanation (`IngredientWords.vue`) and a typed length of time go into the draft with every key, the field keeps the text as typed until it is left (`composables/forms/useTypedText.ts`): a save that ends meanwhile takes nothing (0.17.1, counter-review finding 1). The mark goes with the click on save, what is marked since stays. Tests `RecipeViewWindowWords.spec.ts`, `useOwnSave.spec.ts`, click case 118 |
| The window at a tile and the folded groups of the card: the window follows its tile into another group (Fund 35) | `composables/blueprints/useTileWindow.ts` (`openWindowAt`: open the group, bring the tile into view, hang the window there; `showTileAt`: the same without a window, the page moves only when the tile is out of view; type `TileWindow`), `composables/blueprints/useCardFolds.ts` (which group is folded, `reveal`, exposed by `RecipeCard`), `composables/panels/useAnchoredPlacement.ts` (never into the corner) |
| Fixed values in the flow (chips with an editor; a value with two kinds as its fixed kind, R36-6: "unter 30" → number, "um 07:00:00" → time, a value of an action with the switch to a formula while it is fixed (0.18), several times and "ist / ist nicht" stay fixed; for a state the value editor of the recipe page says why, `isFixedState` → `FlowView` → `ChipEditorPopover` `note`, owner 13.12.), marker flow back to `!input` | `utils/blueprints/ownPlaces.ts` (`placeSelector`, `isFixedState`), `unmarkedFlow` in `utils/blueprints/recipeFlow.ts` |
| The save line's list of changes | `utils/blueprints/ownChanges.ts`, `composables/blueprints/useOwnChangeText.ts`; what a flow change was (`FLOW_OP`, `opOf`): `utils/blueprints/flowOps.ts` |
| Paths a draft knows (missing fixed values, places of fixed ingredients, the automation's places of a new blueprint) kept on their step through a change | `utils/blueprints/followPlaces.ts` (in `ownBlueprintStore`: `changeFlow`, `makeSlotAt`, `unmakeSlotAt`) |
| Switching over right after B: the automation's own value per ingredient (counter-review G14) | `utils/blueprints/ownValueAt.ts` (`originsOf`, `ownPathsOf`, `keepOwnValue`, `keepOwnThing`, `keepPlaceOnSet`, `ownStepsAt`, `adoptValuesOf`, `ownAdoptCheck`) |
| The card "Identität" (name, explanation, author, source) in B and on every own blueprint | `components/blueprints/OwnIdentityCard.vue`, `editIdentity` in `stores/ownBlueprintStore.ts` |
| "Blueprint teilen": the page, its state (open, decisions, check, jump), where a finding is changed, framed lines | `components/blueprints/BlueprintShare.vue` (button in `BlueprintDetail.vue`, shown by `StudioDetail.vue`), `stores/blueprintShareStore.ts`, `utils/blueprints/shareBits.ts`, `goTo` in `RecipeView.vue`, `utils/downloadText.ts` |
| Versions (package 6): list per blueprint, the move dialog's state, moving, "Wert eintragen …", "Datei entfernen" with "Rückgängig" (`restoreCopies`) | `stores/blueprintVersionsStore.ts` (its types in `types/blueprintVersions.ts`); the head's line while filling in: `components/blueprints/versions/BlueprintFillingNote.vue` |
| "Löschen" of a blueprint (R36-12): question, reason before the click, after deleting | `stores/blueprintDeleteStore.ts`, `components/blueprints/BlueprintDeleteDialog.vue` (mounted in `StudioDialogs.vue`), button in `BlueprintDetail.vue`, `blueprintMenuOf` in `composables/contextMenu/useStudioContextMenu.ts` (`CONTEXT_KIND.blueprint` on the rows of `BlueprintList.vue`), `canDeleteBlueprint` / `blockingUsers` in `utils/blueprints/blueprintList.ts`; backend `OwnBlueprintsService.delete` / `restoreCopy` |
| "Für welche Automationen soll Version N gelten?" (save and move): rows, hints, picks | `components/blueprints/VersionTargetDialog.vue`, `utils/blueprints/versionTargets.ts` (the notices above the save line in `planNotices.ts`); save in `BlueprintDetail.vue` through `composables/blueprints/useOwnSave.ts` (`askSave`), what it changes against the file now (R36-1) in `useFileChanges.ts`, move in `BlueprintMoveDialog.vue` (mounted in `StudioDialogs.vue`). The ticks live in `composables/blueprints/useTargetPicks.ts`. After a save that failed (Home Assistant away, a refusal) the save dialog stays open with its ticks and the note, the message is the error toast, a second click saves again; refused because the file or its users changed since the plan (`changedSincePlan` in `services/ownSaveRefusals.ts`), the open dialog reads its rows again and keeps the ticks of every row that is still there (0.17.3; tests `useOwnSaveStaysOpen.spec.ts`, `VersionTargetDialog.spec.ts`) |
| Tab "Versionen" (E3 a) and its compare dialog with "Version N zurückholen …" | `BlueprintVersions.vue`, `BlueprintVersionDialog.vue` (on the shared frame `versions/VersionDialogFrame.vue`; versions read by `useOwnVersionRecipes`), `utils/blueprints/recipeVersionLines.ts`; the time of a version or "Zeit unbekannt" (Fund 119) in `useOwnVersionTime`, the row type in `types/ownVersion.ts`; the restored draft in `ownBlueprintStore.restoreInto`, against a file changed outside in `useOutsideFile` (`outsideFileOf`, also for the tab; Fund 96) |
| Frozen copies folded into their blueprint's row (`older`), `byUser` still per file | `foldCopies` in `utils/blueprints/blueprintList.ts`, `stores/blueprintsStore.ts` (`allRows`, `rows`) |
| "Aus Blueprint: X · Version 2, es gibt Version 3" (a chip in the blueprint colour) and "Auf Version N umstellen …" in the automation | `components/entries/detail/EntryBlueprintLink.vue` (in `EntryDetailHeader.vue`); the list row's mark and tooltip in `EntryListRowName.vue` |
| The blueprint colour (0.17.3): where it shows | green like the colour of a kind (`.kind-blueprint`, [themes.md](themes.md)): the chip "Aus Blueprint" in the head of an entry, the symbols of the rows of `BlueprintList` (and the card at the pointer while one is dragged), the symbol tile in the head of `BlueprintDetail` (`BlueprintHeadSymbol`, the tile of every detail head `components/common/HeadSymbol.vue`; the title column beside it keeps 180 px like the head of an entry, so on a narrow screen the buttons go below the name instead of breaking it letter by letter). A blueprint HA cannot load stays red in both. **Not green on purpose** (owner 23.12.): the navigation row "Blueprints" (no fixed row there has a colour), entries made from a blueprint (they keep the colour of their kind, their list mark stays grey), the menu rows "Aus Blueprint …" and the button "Blueprint daraus machen" |
| "Auf älteren Versionen" in "Benutzt von" | `BlueprintUsers.vue` |
| An automation on an older version: its own version's tiles; "Wert eintragen …" and "Läuft gerade" | `BlueprintValuesView.vue` (`filling`; the notes above the tiles about own steps that stop in `composables/blueprints/useFillingLoss.ts`), running poll every 5 s in `composables/blueprints/useRunningNote.ts` (also the name field, see [entry-actions.md](entry-actions.md)) |

`core/` is copied to the frontend and the backend (see [recipes.md](../recipes.md#shared-code-in-core)).

## Call chain

**From outside** (file, link, pasted text; scene A5): "Blueprint holen" in the list head →
`BlueprintImport` in the detail column. Under the hint, on the start page only and always shown,
`BlueprintImportHelp` (owner 11.12., dummy v84 variant A) explains where the link behind a forum's or
GitHub's "Import Blueprint" button hides: a sketch made of the app's parts (the button, a browser menu
with "Link kopieren" marked, an arrow to "hier einfügen" in a plain solid frame) and a sentence that
carries it for screen readers (the sketch is `aria-hidden`). The browser reads the file (size checked before reading) or
fetches the link (`fetchBlueprintText`: an "Import Blueprint" link is unpacked first, see below; only
http(s), user and password dropped, a GitHub page or a gist turned into its raw file, no cookies, no
referrer, 15 s, `content-length` and the streamed body cut at 1 MB; a forum link is not tried and asks
for the copied text; a refused load (CORS) says to download the file and drop it, or to paste the
text). **"Import Blueprint" links** (`unpackImportLink`): `my.home-assistant.io/redirect/blueprint_import/`
(with or without the end slash), the link maker `my.home-assistant.io/create-link/?redirect=blueprint_import`
and the address the button opens in one's own HA (`/_my_redirect/blueprint_import`,
`/config/blueprint/dashboard/import`, any host) give their one `blueprint_url`, which then goes through
all the rules above like a pasted link (forum hint, raw file, http(s) only). Refused with `haLink`,
without loading anything: any other my.home-assistant.io link (another redirect), no, an empty or two
`blueprint_url`, and an inner link that is such a link again (one level only). The kept `source_url`
is the inner link, like HA's own import (HA keeps it as given; HomeAce without query and token).
HomeAce's backend never goes to
the internet → `POST /api/blueprints/check` → worker: size ≤ 1 MB,
`readHaYaml` (HA's rules, only `!input`) → `checkBlueprint` (gate) → `recipeFromBlueprint` →
`writeYaml(blueprintTree(recipe))` → that YAML read back must be the same tree → answer: recipe and
texts, never the YAML. The preview shows name and description as text, what it needs, and "Schau
drauf" (`looks`, see Rules). Saving (`POST /api/blueprints/import`)
sends the text again and runs the whole check again; `blueprint/save` gets only the YAML HomeAce
wrote, and as `source_url` the link without user, password, query and fragment (`storedSourceUrl`,
`core/blueprints/import/sourceUrl.ts`). The backend cuts it again itself, and so the `source_url` a pasted
text or a file brings along (the reader, `readBlueprint`): HA keeps that one when no link is named.
Only the newest check counts: going back, closing or a new input makes a link still loading drop its
result; a file dropped while "Wird geprüft" is not taken. When a blueprint with the same name and
author is there already, the preview says so neutrally ("Eine Blueprint mit diesem Namen gibt es
schon": name and author are only what the text claims) and brings `existingPath`, its
`existingSourceUrl` and `existingLooks`. "Als Kopie speichern" uses the free `suggestedPath`;
"Bisherige ersetzen …" asks in the confirm dialog, which shows where each came from side by side
(older left, new right; the host of `source_url`, "Aus Text oder Datei" for a pasted text or a file),
marked when they differ or one is unknown, and the "Schau drauf" lines the new version has and the
one there has not ("Neu: …"). Only then it sends `existingPath` with `allowOverride`.
**HA is asked about the automations on it first** (0.17.3, Fund 82): HA saves a new text over a
blueprint without looking at them, so one that lacks a value of the new text or that HA no longer
loads stood still without a word. Opening the dialog asks `POST /api/blueprints/import/plan`
(`ImportReplaceService`, the same `judgeUsers` as before an own blueprint's next version is saved);
the dialog (`import/ImportReplaceDialog.vue`, origin block in `ImportOrigin.vue`) has one row per
automation from the start ("Wird geprüft …"; the rows scroll in an area of one height,
`min(200px, 30vh)`, and the note below them has room for two lines from the start, so the dialog
keeps its size when the answer comes, however many sentences a row gets: 0.17.3, Fund 6 of the
counter-review, click case 159 compares the height before and after), then "Passt", "Steht danach
still, bis du dort „Mehr“ einträgst" or "Steht danach still: …" with HA's reason or HomeAce's own
words (`useWhyText`). "Ersetzen" waits for that answer; replacing stays possible, since a blueprint
from outside has no version to stay on ("Ersetzen geht trotzdem; die Durchsicht nennt sie
danach."). The click sends those rows as `allowStill`; the backend asks again and refuses the whole
replace when one more would stand still (`409 BLUEPRINT_REPLACE_STILL`), so nothing slips through
between the dialog and the click, nor from a client that never asked.
**Own steps that lose their trigger ID are named too** (0.17.3, Session 149): the plan reads the
blueprint as it is at the path now and answers `lostAsks` per automation, the same
`asksOf` / `lostAsks` (`own/own-asks.ts`) as before an own blueprint's next version is saved. The row
then says "„Danach“: die eigenen Schritte hier fragen nach „first“. In der neuen Fassung hat kein
Auslöser diese ID, sie laufen nach dem Ersetzen nicht mehr." in place of "Passt", or as a second
line below "Steht danach still …". It is a hint without a lock: HA loads the automation, so the
row is not sent as `allowStill`. Read from the stored values only, never from a state.
**Own steps whose place is gone are named too** (0.17.3, Session 154, Fund 2 of the counter-review):
`lostAsks` is silent on purpose when the new text no longer has the place, and unlike the version
dialog of an own blueprint this dialog had no sentence for it, so such a row said "Passt" while the
automation's own steps never ran again. The plan now answers `unused` (the keys `judgeUsers` already
finds, with the name the blueprint so far gives them and whether it is a place). The row says
"„Danach“: die eigenen Schritte hier gibt es in der neuen Fassung nicht mehr, sie laufen nach dem
Ersetzen nicht mehr." (warning, also when the place only got another key) and, quietly like in the
version dialog, "„Wort“: der eigene Wert hier hat in der neuen Fassung keine Wirkung mehr" for a plain
value. Hints without a lock, never "Passt" beside them. The words are built in
`composables/blueprints/useReplaceHints.ts`. When HomeAce cannot read the blueprint so far, it cannot
tell a place from a value, and it does not know which trigger IDs own steps ask for (`lostAsks` is
never there then). The plan says so per row (`isOldUnread`), and the row does (0.17.3, counter-review
of Session 154, Fund 5; before, lost own steps were a grey "keine Wirkung mehr" under their key and
lost trigger IDs were not said at all): "HomeAce kann die bisherige Datei nicht lesen: Ob eigene
Schritte hier nach dem Ersetzen noch laufen, bitte selbst prüfen." (warning, `replaceOldUnread`),
and what goes is still said as a value by its key, but as a warning: it may be own steps. Such a row
is never "Passt".
**The rows are everyone on the file** (`usersOnFile`, like the list's count): also automations that
stand still or are disabled in HA. HA does not name those as users, so before 0.17.3 such a row was
there while "Wird geprüft …" and gone with HA's answer, and a disabled automation that would lack
a value was replaced without a word.
**A run in progress** (0.17.3, question 8 of Session 150): replacing reloads the automation, which ends
a run that is going on (measured: two waiting automations were finished 2 s after replacing). A row of
an automation that runs right now says "Läuft gerade: Ersetzen bricht den Durchlauf ab" as its first
line (warn colour, play icon, `data-import-replace-running`, text `blueprints.import.replaceRunning`).
Asked like the other places (`useRunningRows`, every 5 s while the dialog is open); a failed question
counts as "nothing runs". A hint, never a lock: the button stays as it is.
An own blueprint (`homeace/`) never has the path of an import, so a text named like one (same kind,
case and outer spaces ignored, `hasOwnNamed` on the list in the browser) shows the same block with
"Eine eigene Blueprint heißt genauso …" and only "Speichern": it lands under "Importiert" next to
the own one, which nothing replaces (review finding R36-13).

**Folders not for imports** (review 0.17, point 6): the author becomes the folder like in HA's own
import, but never `homeassistant/` (Home Assistant's own blueprints, e.g. `motion_light.yaml`) or
`homeace/` (own blueprints). Such an author goes to `imported/` (`importPathFor`,
`reservedFolderOf`), and the preview says so before saving with a block in the look of "Gibt es
schon" (`reservedFolder`, `blueprints.import.reserved.*`, `data-import-reserved`): "Ordner von Home
Assistant. Die Blueprint nennt als Autor „homeassistant“ …" / "Ordner für eigene Blueprints. …". So
"Ersetzen" can never overwrite one of HA's blueprints with a text from outside; the backend refuses
`homeassistant/` and `homeace/` for imports again (`isWritablePath`, `BLUEPRINT_PATH_INVALID`). HA's
own blueprints stay readable and can be filled in.

**A newer Home Assistant** (0.17.0, Fund 27, Session 64's probe): HA saves a blueprint whose
`homeassistant: min_version` is above its own version without a word and refuses only when it is
used (creating an automation from it fails). So the import preview and the filling in say it
before the click, in a calm block like "Gibt es schon" (`NewerHaNote`, `data-newer-ha`): "Braucht
eine neuere Home Assistant. Die Blueprint nennt Home Assistant 2026.4.0 als Mindestversion, deine
ist 2025.8.0. …" (`blueprints.newerHa.import` / `.fill`; both versions plain text). Nothing is
locked: saving and "In HA anlegen" stay. `needsNewerHa` (core) compares; no hint when the
blueprint names no version, when either version is unreadable or when HA's version is unknown.
HA's version comes with the editor's catalog (`get_config`, `EditorCatalog.haVersion`). Not in the
blueprint's own page and not in the values of a finished entry (A4). Clicked anyway, HA refuses the
new flow; then `FlowCheckService.explain` asks HA's version (`BlueprintRepository.haVersion`)
and answers `BLUEPRINT_NEEDS_NEWER_HA`, the toast says the hint's title and sentence instead of
"Ein unerwarteter Fehler ist aufgetreten." The other causes: see "Home Assistant is asked first" below.

**Installed** (scene A2): `blueprint/list` gives the header; `blueprint/substitute` with a marker
(`homeace-input-<random>-<key>`) for every input gives the body; markers become `!input` places again;
the tree goes through the same worker check. An answer of `blueprint/substitute` over 8 MB is not
read (YAML anchors in the file can blow it up; [architecture.md](../architecture.md#backend-modules)):
the blueprint is refused as `limit`, like a body that grows too large after reading.

**Using one** (A3): frontend `openWithArea` / `buildForm` → `POST /api/blueprints/flows` → read the
blueprint as a recipe (as above) → `cleanValues` (only its inputs, plain JSON, limits) → `buildForm`
against the home facts (missing refuses, wrong warns) → `FlowsService.create` with
`{ use_blueprint: { path, input } }` (name, folder, first version) → `EntriesService.update` for icon,
area and labels. The flow is a plain HA blueprint automation and runs without HomeAce.

In the UI: "Verwenden" → `blueprintFill.start` (devices once, `prefillForArea`; the area field runs
it again) → the detail column shows `BlueprintFill`, the list column `BlueprintFillList` until the
form is created or dropped; the navigation only narrows the list (`scopeOf`). Created → the page
opens the entry in its folder, then the form is dropped. A value HomeAce filled in carries the
note `blueprints.fill.suggested` (`utils/blueprints/suggestedText.ts`): "… in „Küche“" for the
chosen area, "… im Zuhause" when none is chosen or the area is gone (review finding R36-11).

**Changing values** (A4): the flow tab of a flow whose `blueprint` is set shows
`BlueprintValuesView` → `GET …/flows/:entityId/values` → form → `PUT …/values` → same checks →
`EditorService.saveBlueprintInput` replaces only `use_blueprint.input` and records a version. Loading,
saving and "Wert eintragen …" go through `loadOrderStore` (0.17.1; [helpers.md](helpers.md), "back to a
helper while it saves"), so an old value shown again never goes back to HA with the next save.
**Changed in HA meanwhile** (0.17.3, Fund 65; the guard of flows, helpers, groups and scenes):
`useValuesSave` sends `base`, the values the edits started from (`draftsStore.blueprintValues[…].base`).
When HA's stored `input` differs (key order aside), `changeValues` writes nothing and answers `409
FLOW_CHANGED_IN_HA`; the page loads HA's values quietly, the edits stay, and the save line says
`save.remoteChanged` ("Inzwischen in Home Assistant geändert. Speichern überschreibt das.") instead of
a toast. Values that do not pass the check answer the same way while HA's differ (the page reads HA's
first); HA being away or too slow during that check stays what it is (`HA_UNREACHABLE…`, `HA_TIMEOUT`),
it is no change by someone else. The next save sends HA's values as `base` and overwrites on purpose. The same note shows
before the click when the page loaded HA's newer values onto a kept draft. "Wert eintragen …" (the
move, `POST …/flows/:entityId/move`) sends the same `base` since the rest of Fund 65 (0.17.3):
`moveFlow` refuses the same way before anything moves, `blueprintVersionsStore.finishFilling` throws
every refusal and stays filling, and `useValuesSave` says it like a save of values (the save line, or a
toast with the reason). The move dialog's own "Umstellen" (`confirmMove`) reads the values just before
it moves and sends them as `base`; a change in between stops it with the refusal's toast.

**Own steps in a place** (point 6, A3 and A4): `RecipeView` while filling in hands `SlotLane` to
the slot block (`RECIPE_MARKS.slotLane`). The lane builds a small flow of its own from the place's
value (`laneConfig` → `toDisplayFlow`), its blocks prefixed `slot:<key>:`, and provides
`FLOW_EDITING` with editing on only inside: the blueprint's blocks around it stay locked. "+", the
step menu "⋮" and a dropped entity change the steps (`applyStepChange` with the editor's
`applyFlowChange`) → `set-value` → the fill store or the values draft. No step left → no value
(HA takes the default). Saving sends the steps as the place's value; the backend checks them like
every value and their shape (`notSteps`), and their descriptions again like a flow's
(`requirePlaceDescriptions`: new or changed ones one line of at most 100; the stored ones and the
blueprint's default stay; finding 11; the places are walked by position, so one named `data`,
`target` or `options` is checked too, counter-review G12). Moving a step between two others, its description, folding
(kept under `<flow>#<place>`) and the line under an event trigger work as in a flow: the page id of a
step carries the place's key (`laneIdPrefix`), so the lane hands `blockId` to the drops and the event
lines and `idPrefix` to `useFlowFolds` (copy, trash and "Rückgängig" at a step's row since 0.17.1,
kept under the same key, see [flow-editor.md](flow-editor.md#copy-and-delete-at-the-row)); a description goes by the block's `position` (review 16.12.,
findings 8–10: before, a step dropped there landed at the end, a description was dropped without a
word, the event line was missing and folds were not kept).

**A step that is no mapping** (Session 110, finding 1): among conditions HA takes a formula as a plain
text (`"{{ … }}"`). The place's steps are read by one rule, core `listOfSteps` (`placeSteps.ts`: the
lane, the count on the tile, the place's default): every entry stays, only empty ones go (`- `, a text
of blanks). The lane shows the text like a flow does (`withKeptItem`: "Deaktivieren" and "Beschreibung"
grey with the reason), and a change elsewhere in the place saves it letter for letter. Pitfall: the
list on the page is the list that is saved, so never filter it for what HomeAce knows. Until preview.5
the text was not shown and the next change saved the list without it; with no change in the place,
saving was refused, as the backend took mappings only.

**The list for a place** (0.17.0, Fund 21): while a place for own steps is marked (A3 always, A4 as
soon as it is marked; `isListShown`), `BlueprintFillList` shows what can become a step of its kind:
`stepCandidatesFor` keeps the entities for which `entityFit` (the same test as dropping them onto
the lane, `place: "lane"`) has choices: scripts and scenes first, then devices (lights, switches …);
sensors drop out of an action place, scenes out of a condition place. Nothing else is offered, so
there is no "Auch zeigen, was nicht passt". The navigation narrows it and counts what fits
(`stepFitCountsFor` in `useNavNarrowing`); a long list groups by area as every list. The line above the
rows says what a click does before the click ("Ein Klick hängt es ans Ende von „…“ … oder zieh die
Zeile in den Platz"). **Drag:** a row is a plain entity drag (`FillListRow`), the lane takes it like
any entity (`useFlowEntityDrop`, it lights up, the sign says what happens). **Click:** the lane
registers itself in the fill store (`registerSlotEnd`); the click calls `appendToSlot(key, entityId)`
→ `useFlowEntityDrop.appendTo`: the same choices menu as a drop at the end ("Einschalten" …, a
script asks "Ausführen" / "Starten"), anchored at the lane's "+", the new step flashes. **While the
"Ablauf" is folded** there is no lane (it is not rendered), so the click goes to the place's tile
instead and does what letting go there does (0.17.0, Fund 37; before, the click did nothing at all):
the menu at the tile, the step at the end of the place, the tile flashes with its new count, the page
stays where it is. The tile registers in the store too (`registerTileEnd`); `appendToSlot` takes the
lane where one is registered, else the tile (`utils/blueprints/slotEnds.ts`). The click
always means the end of the lane's own list; "Wohin genau?" is a question of the drop only. Rows are
never ticked (steps repeat). On a phone the click first brings up the detail (`openDetail`).

**The tile of a place** (0.17.0, Fund 26, dummy version 92; A3 and A4, desktop only): the tile of a
place for own steps takes a drop too, and has no rules of its own (owner 15.12.: „die Kachel hat
keine eigenen Regeln“). Letting go on it is the click on a row of the place's list: the entity goes to
the end of the place's own steps with the same choices. `useSlotTileDrop` answers with the place's
test (`slotTileAnswer` → `entityFit` at the place `lane`, the open entry itself refused with the
list's sentence), so the tile and the lane light up and refuse alike (`flow.drop.why.*`). The sign
says where it lands, "Loslassen: {what} in „{place}“ · als letzter Schritt" (`flow.drop.sign.branch`
with `flow.drop.lastIn.<section>`): `what` is the one choice that goes in without a menu (a scene:
its action) or "neue Aktion" / "neue Bedingung" / "neuer Auslöser" followed by ", du wählst gleich"
(`flow.drop.youPick`). Like a drop into the lane itself, the drop marks nothing (0.17.0, Fund 28,
owner 15.12.: „Kachel anklicken und passend zu ist ok, aber nicht wenn ich etwas drauf ablege“): the
list column stays as the user left it (the marked tile and its list, search, filter, or the entries
in A4), and the tile and the flow get no frame. **The page stays where it is** (0.17.0, Fund 36,
owner 17.12.: „das nervt wenn man vieles nacheinander befüllen will und es scrollt ständig weg“):
the "Ablauf" neither opens nor scrolls, whether it is folded, open, or the place sits in folded
steps. The tile takes the drop itself: every place tile while filling in holds `SlotTileChoices`,
which registers as the place's tile end in the fill store (`registerTileEnd`; the drop calls
`appendAtTile`, never the lane) and builds the place's small flow from its value as the lane does
(`useLaneFlow`). The drop runs
`useEntityChoices.appendTo` there: the place's own menu opens at the tile, the pick changes the
place's value as the lane would (`applyStepChange` → `SLOT_STEPS.set`), and the tile flashes with
its new count ("1 eigener Schritt"); a lane on the page shows the step from the value, without
flashing or scrolling. "Zur Stelle" on the tile goes to the place afterwards, as always (Fund 25).
Places of one ingredient share one value (HA puts the same steps into every `!input`), so a tile
with several places asks nothing more: the step shows in each. Every other tile in A4 takes rows
like in A3 (0.17.1, Fund 47, see Rules).

**A place without a lane** (0.17.0, Fund 26, owner's word on questions 1 and 2): an ingredient for own
steps the flow does not use, or uses only in a formula (`variables: { extra: !input x }` read by a
template: a place for "Zur Stelle", but no lane), takes nothing. One rule, `hasLaneIn` (a place
whose block is the lane, `RecipePlace.isLane`), for the tile and the list: the tile is grey with
"„{name}“ wird im Ablauf nicht benutzt." (`blueprints.fill.list.unused`, A3 and A4), and the list
says the same sentence in place of "Ein Klick hängt es ans Ende …" (`data-fill-unused`), its rows
pale with that reason (`useSlotList`, `FillListRow` `blockedWhy`, the Fund-19 pattern); a click
shows why and puts nothing in.

**The order of the ingredients** (0.17.0, Fund 22, own blueprint and "Blueprint daraus machen"): the
order of `recipe.ingredients` is the order of `input:` in HA's blueprint (a section stands where its
first input stands, inside it `section.inputs` says it), so HA's own form shows the same order.
`moveIngredient` (core) puts one before or after another and answers the recipe as it was when that
is refused (itself; another section, `moveRefusal`). A tile of the card is grabbed anywhere (10 px,
`useRecipePlaces.pressPlace`); its **group** is the tiles container it stands in
(`data-reorder-group`: `need`, `plug`, `settings:<section>`; "Fest eingestellt" tiles have none).
Over its own group it lights dashed, a bar between two tiles shows the place (`placeAt`, a vertical bar
in a row of tiles, a horizontal one in a column; the line of the flow, `.flow-insert-line`), the sign
says "Loslassen: hierher setzen" or, grey, "Steht schon hier"; letting go moves it and the tile
flashes; the tile being dragged stays pale (`recipe-tile--lifted`). Over another group of the same
mode (a device tile over "Einstellungen") or another section: grey with the reason. **Dropping a tile
on a group of another mode still changes its mode** (Pflicht / Optional / Fest, as before 0.17.0
Fund 22; there is no position then). "Nach vorne / Nach hinten" (the tile's context menu, long press on
a phone) move it one place in its group, only where there is room. "Verwerfen" brings the old order
back; the save line says "Reihenfolge der Zutaten geändert" (`ownChanges` kind `order`). Read-only
blueprints (HA's, imported ones) have no tile drag.

**The open entry in that list** (A4, 0.17.0, Fund 21): an automation or script that changes its own
values finds itself among the rows; put in as a step it would start itself. Its row (`FillSession.entityId`
→ `blockedOf` in `useSlotList`) is pale with the label "diese Automation" / "dieses Skript" (the
small label of the entity list's rows, "deaktiviert", "Mitglied"); a click does not put it in but
says why in place of the second line (`useBlockedReason`, Fund 19: "Eine Automation kann sich nicht
selbst starten."); dragged, the lane refuses it in grey with the same sentence (`useFlowEntityDrop`
option `selfWhy`, `selfId` = the entry). The list of every other tile treats its row the same way
with the sentence of the drop (0.17.3, Fund 97, see "In a finished entry" further down).

**A YAML field** (point 6): an input whose selector has no field (`FIELD_KIND.yaml`, e.g. `object`)
shows a code editor in the list column (`FillYamlField` with `CodeEditor`). 450 ms after typing →
`POST /api/blueprints/yaml-value` → worker (`checkYamlValue`: size, `readHaYaml`, `cleanValues`) →
the plain JSON becomes the value; only the newest answer counts. While a text is being checked or
was refused, saving is held back (`yamlOpen` in the required list) and the old value stays. Saving
checks the value again.

**Own blueprint** (B): "Blueprint daraus machen" (head of an automation or script without a blueprint,
or its context menu) → `ownBlueprint.startFromEntry` (from the context menu through `useOwnStart`: while the page holds a new blueprint not saved yet, it first asks the page's own question "Neue Blueprint verwerfen?" in `OwnStartDialog`, and only "Verwerfen" starts the next one; review 16.12., finding 3. Once saved, the next one takes the page like "Fertig") → `recipeFromAutomation` +
`withThingsAsIngredients` → `OwnBlueprintNew`: things required, everything else under "Fest
eingestellt". A key a formula reads is never a word Jinja keeps: a thing named "Filter" gets `filter_2`
(review 16.12., finding 14). A thing HomeAce still cannot make an ingredient (a formula quotes it
outside `{{ }}`, e.g. in a `{# #}` comment: `formulaNotReplaced`) stays fixed everywhere; the page
names it before anything is clicked (`OwnSkippedNote`, "Bleibt fest: … ", in the look of the import
preview's notes; `FreshDraft.skipped`). It works for a flow disabled in HA like for an active one since
0.17.3 (Fund 109: the flow is read from its file; before, a real HA answered `FLOW_GONE`). When HA really
no longer finds the flow, the toast says the flow tab's own sentence (`flow.gone`), never the backend's
with the bare entity ID (Fund 113, `composables/blueprints/makeFailedText.ts`). A helper in place of a value is a thing too (R36-7, 0.17.0, `core/blueprints/form/entityValues.ts`):
`at` / `after` / `before` at an entity (`input_datetime.weckzeit`), `above` / `below` at an entity
(`input_number.lux_schwelle`), and `state` of a state condition at an input helper (HA compares with that
helper's state; other entity IDs there stay text). A list of a time and a helper stays fixed (it is no
one kind), sharing still names the helper. Ingredients are named after their thing (`utils/blueprints/thingNames.ts`):
an entity by its name, a device by the device (from `lookups.deviceContext` and the flow's
`deviceNames`), an area by the area, a list of two or more entities by kind and count (R36-9,
0.17.0: "2 Lampen", "3 Entitäten" for mixed kinds; `entityListOf`, words `blueprints.thingCount.*`, not
by its first entity). A device or area whose name another thing of the flow has gets
`blueprints.own.sameName` ("Floor lamp (Gerät)"). Names still the same get the area (entities from
the entity list, devices from `GET /api/devices`): "Floor lamp (Wohnzimmer)", a device "Floor lamp
(Gerät, Wohnzimmer)"; still the same, a number from the second on ("Floor lamp 2", never a name in
use). Only a proposal on new blueprints, shown and changeable before saving; saved ones keep their
names, HA renames nothing. A device block that names its entity by registry ID keeps its device
fixed (`isPinnedDeviceBlock`, see Pitfalls), with the hint `blueprints.own.pinnedDevice` at the
block while making or editing. A device block (`domain` and `type`) that names its entity by entity
ID keeps its device fixed too and only the entity becomes the ingredient (`isDeviceBesideEntityBlock`),
with the hint `blueprints.own.deviceBesideEntity` ("Das Gerät bleibt Floor lamp, wirkt aber nicht:
…", `DisplayBlock.deviceBesideEntity`, only while the entity is an ingredient). A device that is
still an ingredient gets a filter from its blocks (`selectorForThing`, Demo-Fund 1): next to an entity
`device: { entity: [{ domain }] }`, in a device block without an entity (`domain` names the
integration there, e.g. `mobile_app` of "Send a notification") `device: { filter: [{ integration }] }`;
several blocks give several filters ("or"), a block without `domain` or `type` none. A place moves by dragging between the groups, the context menu (`data-ctx="place:…"`)
or the window's switch (`ownEdit.ts`: `openPlace`, `setRole`, `fixPlace`). Save → `POST
/api/blueprints/own` → worker check (`checkRecipe`) → free path in `homeace/` → `blueprint/save`
without overwrite → version 1 in its history. The automation stays as it was. The page counts as
saved (`savedAs`, the "umstellen" button appears) only after the blueprint list is read again, so the
button never stands there locked while saving ends (Session 50). Changed on while it was being saved:
the blueprint is in Home Assistant, the page stays open (no `savedAs` yet) and holds the changes
against version 1. Its save line is then the one of every own blueprint ("1 Änderung", "Verwerfen"
brings back what was saved), saving writes version 2, and leaving asks nothing: the changes wait at the
blueprint (`dropFresh`).

**Switching over** (right after B): "Automation auf die Blueprint umstellen …" (for a script "Skript auf die Blueprint umstellen …", the dialog and the discard text name the script too, R36-10) → the confirm dialog
says from `checkAdopt` whether it runs exactly as before (a missing required value locks the button;
before comparing, the automation gets the blueprint's bridges: an entity in quotes in a formula,
`states('sensor.x')`, becomes `states(x)` with `variables: { x: sensor.x }`, so a bridge or the other
kind of quotes never counts as a difference, Session 36 R36-3; any other difference still warns; a run in progress is named, "Läuft gerade: Umstellen bricht den Durchlauf ab", asked once before the dialog opens, R36-4)
→ `POST …/flows/:entityId/adopt` → values checked → `checkAdopt` again on the stored flow →
`EditorService.adoptBlueprint`: state kept as a version, `{ id, alias, description, use_blueprint }`
saved three times.

**Places for own steps** (0.17-Fund 15, dummy 89; the owner wants scripts and scenes per room in the
"Dann" of a branch): in an own blueprint (making or editing), the "⋮" of an action step
(`useFlowPopover` → `BlockExtras` from `useOwnSlots`, values with the prefix `x:`) offers "Zum Platz
für eigene Schritte machen" and, in a nested list with more than one step, "Alle N Schritte von hier
…". Steps that would run differently in a place keep their line, grey with the reason (review
16.12., finding 7, `slotLockOf`; `makeSlot` refuses them too): several steps of "Gleichzeitig"
(`parallel`) would run one after another in the place's `sequence` (`lockParallel`), and a step
that sets a variable (`variables`, `response_variable`) would set it only inside the place, not for
the steps after it (`lockVariables`; for "Alle" `lockVariablesAll` with the count). A variable set
by a step inside (then/else, choose/default, sequence, parallel, repeat …, down to 64 levels, deeper
counts as one) locks too (`lockVariablesInner`; finding 7 v2, owner: "lieber einmal zu viel
grau"); a `variables` under `data` stays a script's. A `parallel` inside a step does not lock: in a
place its branches still run together. One step of "Gleichzeitig" still goes. The menu then asks again in the same spot: "Leer lassen" (HA's `default: []`) or "Bisherige
Schritte als Vorgabe" (grey with the reason when a step uses an ingredient, `keepNo`, or while
a fixed value in them is still missing, `keepMissing`: it would be saved empty in the default;
`makeSlotAt` refuses it too, counter-review G2). "+ Aktion"
offers "Platz für eigene Schritte" in every actions list; the steps there stay. The "⋮" of a place
offers "Wieder zu festen Schritten machen", its sub naming what comes back (the default steps or
nothing) and how many automations use the blueprint. `makeSlotAt` → `makeSlot` replaces the steps by
`- sequence: !input <key>` and adds an optional ingredient with an `action` selector, named from its
branch (`slotNameFor`: "Taste 1 kurz" from `1_short_release` in the branch's condition, else
"Eigene Schritte N"); ingredients only those steps used drop out (toast names them). Right after B,
the steps go into `thingValues` with the automation's values (`ownStepsAt`: a fixed value changed on
page B is the automation's again, counter-review G14; a step that lost its place, because all its
plain values were ingredients, gets the value an ingredient made "Fest" again kept, G14 review H6;
`slotValues` → `withValues`), so switching
over fills the place with the steps it had. A formula in those steps
reads an ingredient through its bridge variable (`states(temperatur)`); when that ingredient leaves
with the steps, its bridge goes too, so `slotValues` puts a `variables` step in front that gives the
variable the entity it had (review 16.12., finding 12). The dialog then says "läuft danach anders"
(one step more), never "genau wie jetzt". While filling in, a place with a default says "Leer gelassen:
„…“" on its tile. **A filled place names its steps** (0.17.3, owner 17.12.: „bei 20 platzhaltern wirds
schwierig sich an alle zu erinnern“): the tile shows the title of its first step as the flow titles it,
„Script-Arbeitszimmer-Licht-Mittel“, with several „…“ und 2 weitere, and the hint on hovering names
every step (like a thing tile's names, Fund 60); an empty place without a default keeps "eigene
Schritte". A scene's step is named by its scene, as the chip of its row names it (Fund 90:
„Terrassen-Abend“, not HA's title „Aktivieren“; also `scene: scene.x`; `stepTitleOf`, so also in
"Leer gelassen: …" and "… ist wieder fest: …"). **An action with a target names it** (0.17.3, Fund 98):
„Einschalten · Wohnzimmer“, several „Einschalten · Licht Keller, Licht Flur + 2“ (the app's enumeration
of targets, `useThingText` / `thingText`), every name in the hint on hovering; `stepTargetOf` in
`slotSteps.ts` takes `target` or the target keys beside the action (old configs), not for a scene's
step nor for a target in a formula. HA's `all` / `none` read „Alle Entitäten“ / „Keine Entität“ there
too (Session 140). No field of its own: `useStepWords.placeText` through `SLOT_STEPS.stepsText` into
`useFillValueText` (filling in, the values of an automation, the tile's window); the words of device
blocks among the steps load with the page (`stepsOfPlaces`). Outside a recipe page (the list
"Zutaten" of the fill list) the count stays ("2 eigene Schritte").

**Editing an own blueprint** (E, E2): the recipe page of an own blueprint is editable at once
(`ownBlueprint.draftFor`). The flow uses the app's flow editor on the marker flow; each change goes
back through `unmarkedFlow` to `!input`, ingredients without a place drop out (`dropUnused`, a
toast names them; after "Löschen" in the one message "„…“ gelöscht. …" with "Rückgängig", 0.17.1, which
brings step and ingredients back to their old places: `ownPutBack`, see
[flow-editor.md](flow-editor.md#copy-and-delete-at-the-row)). A new step asks "Welche Zutat?" for its thing. The mode row ("Wird sie erneut
ausgelöst, während sie läuft") above the flow writes `mode` into the draft (`setRunMode` via
`changeFlow`, only HA's four modes; going back to the saved mode makes the draft the saved one
again, without `mode` when the file has none). The save line names it ("Erneut ausgelöst: Neu
starten"), the versions compare it in the line "Modus". `max` stays as the file has it, as with
automations. An imported blueprint and an automation made from one show the row read-only with
"legt die Blueprint fest" (`FlowView`: `isRecipe` and not editable). An automation with its own
`mode` beside `use_blueprint` (written by hand; HA lets it win, probe9) shows that one instead, with
"eigener Wert dieser Automation": the backend reads it from the stored config (`Flow.ownMode`, the
filled-in config cannot tell), `EntryFlowTab` → `BlueprintValuesView` → `RecipeView` → `FlowView`.
HomeAce never writes one and cannot change it (owner 13.12., "ja B"). The save line lists the changes;
with no automation on the main file, saving writes at once (`PUT …/own`, `stayOn: []`), unless the
plan it asks first has something not shown yet (see below): then that line shows and the next click
saves. What is changed while it is being saved stays (0.17.1, review finding 2; before, the draft was
dropped with it): `settleOwn` (`utils/blueprints/ownSettle.ts`) makes what was sent the new `base`
and counts the steps saved with it (`OwnDraft.savedOps`, `openOps`), so the save line names only what
is new and the next save writes the next version. How many steps are on their way stands in
`OwnDraft.sending`; "Version N zurückholen" while it is being saved clears it, so every step changed on
that version is named (0.17.1, counter-review finding 7: the number of steps alone cannot tell). Words of the save line, also for the page of a new
one: `useOwnChangeWords`. While the draft has changes, `BlueprintDetail` (`useOwnSave`) asks
`POST …/own/plan` 0.8 s after the last change (`preview`) and shows above the save line which versions would drop for the size, and, with
no dialog to come, that the file was changed outside HomeAce (`planNotices`), and that saving adds no
version because nothing changed since the newest one (kind `unchanged`, see "A save that stops halfway").
**Changed meanwhile** (R36-1/2): the draft keeps the hash of the file it was read with
(`OwnDraft.baseHash` from `GET …/read`; after a save, the hash the save itself answers, 0.17.1,
counter-review finding 9: reading the file back may fail, and then nothing guarded the draft any more,
or may find what someone else wrote since, which then passed as the own state); when the plan's `fileHash` differs (changed in HA, or
saved in a second tab), the save line's note says `save.remoteChanged` as in the other editors
(`hasRemoteChange`), the dialog shows it as a notice (`behind`), "Was sich ändert" compares the
draft with the plan's `currentRecipe` (compare lines of the tab "Versionen", mode always named:
`fileChanges`, "Licht einschalten: Flur · Helligkeit 45 % → 30 %"), and the numbers come from
the plan (`current`). HA says nothing live when a blueprint file changes: the plan is asked again
0.8 s after each change, when the tab comes back to the front, and on the save click (no users:
the first click shows the sentence, the next saves). A draft without changes does not follow the
file on its own; its first change shows the sentence. **"Verwerfen" shows what HA holds now**
(0.17.3, Fund 66; `ownBlueprint.discardToHa`, from `BlueprintDetail` and the page of a new one once
saved): the work goes at once, the file is read again (`blueprints.read` with `force`), and the
draft takes that recipe as `base` with its `fileHash`. Before, the state the page was opened with
came back, though someone had saved since. Edited on while it is read, those edits stay on their old
`base` (the sentence above names the change); a file that cannot be read leaves the saved version.
`restoreInto` ("Version N zurückholen") still uses `discard` with that version's recipe. The version's note keeps the save line's
words (what the owner changed). **The own save is never such a change** (0.17.1, counter-review
finding 3): `useOwnSave` keeps each plan with the `baseHash` it was asked for; once the draft stands on
another one (saved, changed on meanwhile) the old answer says nothing. No plan is asked or taken while
the file is being written, a new one 0.8 s after. Test `useOwnSaveNoFalseNote.spec.ts`, click case 118.

**Next version** (E, dialog "Für welche Automationen soll Version N gelten?"):
`useOwnSave.askSave` (in `BlueprintDetail`) → `POST …/own/plan`, then `POST …/flows/running` for its rows → `VersionTargetDialog`
(asked with `checkFlows`, so HA says of each automation whether it would load it; a row with a missing
required value, or one HA would not load, is never picked; one that stands still is always picked,
"A broken version blocks nothing" under Rules; the same notices above the list, known from
the preview when it opens, so the fixed-height dialog does not jump) → `PUT …/own` with `stayOn` =
the dialog's rows not picked, the save line's words as `note` and the plan's `dropping` as `allowDrop`
(`409 BLUEPRINT_VERSIONS_DROP_CHANGED`: toast, the preview is asked again). **Who stays comes from
the plan, never from the list read earlier** (review 16.12., finding 5): an automation a second tab
moved onto the main file is a row of the plan; when the list knew none but the plan has some, the
dialog opens instead of saving at once; no save while the rows are not there. The backend checks
again (`requireStayOn`, `own/own-stay-on.ts`): one in `stayOn` not on the main file is
`BLUEPRINT_NOT_USED`, one going along without a value for a required ingredient of the new version
is `409 BLUEPRINT_GOES_ALONG_MISSING` (toast "„automation.x“ läuft inzwischen auf dieser Blueprint
und bekäme mit der neuen Version keinen Wert für: … Nichts gespeichert …", the preview is asked
again), one HA would not load is `409 BLUEPRINT_GOES_ALONG_REFUSED` ("Home Assistant is asked
first" under Rules), and nothing is written → worker check → the
file changed outside kept as a version first →
frozen copy of the version so far (`frozenRecipe`, checked again) → `blueprint/save` → each automation
in `stayOn` moves onto it (`EditorService.moveToBlueprint`: keep its state as a version, three saves)
→ main file overwritten (`allow_override`) → version N+1. **Forward** (E3 c):
`blueprintVersions.openMove` (from the head or the check-up card "Ältere Version": only this
automation, `isFromEntry`, and the dialog adds "Mehrere auf einmal: über „Benutzt von“ der
Blueprint."; from "Benutzt von": every one on an older version) → `GET …/own/behind` (per automation on a copy: what the newest misses or drops, and own steps asking for a trigger ID it lacks, `lostAsks`)
+ `POST …/flows/running` + the recipes of the versions involved → the same dialog in mode `move` →
per picked automation `GET` its values → only keys the newest still has (`valuesFor`) → `POST
…/flows/:entityId/move` → values checked against that version → `moveToBlueprint`; a copy nobody uses
any more is named, the toast offers "Datei entfernen" (`DELETE /api/blueprints` →
`OwnBlueprintsService.delete`: HA refuses a file in use, the history forgets the copy, its version
stays in the list; no question before, the toast "Datei entfernt" offers "Rückgängig" (R36-14):
`POST …/own/copy` writes the copy again from the stored version, under its old name). **"Wert eintragen …"** (a missing required value): the dialog closes, the
automation opens with the newest version's tiles prefilled (`filling`), the first missing tile
marked; "Speichern und umstellen" sends the move with these values. **Bringing a version back**
(E3 a): "Version N zurückholen …" only makes a draft (`restoreInto`); saving it goes through the
dialog above and gives it a new number. The frontend shows `fillRecipe` / `dryRunInputForBlueprint`
before anything is saved. **The main file changed outside HomeAce** (File Editor …; 0.17.3, Fund 96):
"Jetzt" in the compare dialog is the file as HA hands it back, not the newest version
(`useOutsideFile`: the hash of `/read` differs from `own/versions`' `fileHash`; unknown hashes say
nothing; opening a version reads the file again). The right side says "Jetzt · außerhalb von
HomeAce"; any version that differs from the file, the newest too, can be brought back, with the grey
line „Die Datei wurde außerhalb von HomeAce geändert. Zurückholen setzt sie auf Version {n}.“ in
front of the button (the dialog's note style, `version-dialog__keep`). The draft then starts from
the file (`base`, `baseHash`), so the newest version is a change to save; saving keeps the file's
state as a version of its own first (`outside` in the plan), as after any change outside. The tab
"Versionen" follows the same rule (`outsideFileOf`, one source for both; Session 144): changed
outside, no version is tagged „= jetzt“, and the line „Die Datei wurde außerhalb von HomeAce
geändert.“ stands on top (`blueprints.versions.changedOutside`). Opening the tab reads the file again.

## Deleting a blueprint

Review finding R36-12. "Löschen" sits in the blueprint's head (icon button like an entry's) and in
the context menu of its list row ("Löschen …", group "Home Assistant"). The question is the one
before deleting an entry (`ConfirmDialog`, "Blueprint löschen?", "Endgültig löschen"); its text says
what goes: the file, and for an own blueprint its versions and the files of older versions.

- **Greyed out with the reason before the click** while anything runs on it: "Wird von 2
  Automationen benutzt" (title of the button, `sub` of the menu line; plural in five languages, ru
  with its third form). An own blueprint's row holds the users of its frozen copies too
  (`foldCopies`), so one automation on version 1 keeps the whole blueprint.
- **Standing still on a copy that is gone** (review 16.12., finding 18): a frozen copy deleted
  outside HomeAce keeps its "fehlt" row (not folded); the list names its main file in `copyOf`
  (`withVersionMarks`). Its flows grey out the main file's "Löschen": "Wird noch von 2
  stillstehenden Automationen gebraucht" (`standingStill`, five languages). Deleting would drop the
  recipe they could be written again from. The copy itself counts them as users too: its version row in the
  "Versionen" tab names them and offers no "Datei entfernen", and the backend refuses deleting the
  copy (`own-in-use.ts`, counter-review G4).
- **The backend checks again.** `OwnBlueprintsService.delete` counts the users of the main file and
  of every copy and refuses as a whole, before anything is deleted (`409 BLUEPRINT_IN_USE` with
  `params.count`); other files go through HA, which refuses a file in use itself. A refusal shows as
  a toast with the catalog text, the question stays open and the list is read again.
- **Small footprint:** an own main file takes its copies `<name>_vN.yaml` (each, then the history
  forgets it, so stopping halfway leaves nothing unknown) and its version history along, also the
  copies found by their files that this app has no record of (0.17.3, Fund 118, `foundCopyPaths`):
  they would show as blueprints of their own once the main file is gone. Made anew under the same
  name, it starts at version 1.
- **After deleting:** the toast "„Name“ gelöscht", the list and the check-up read again, the open
  view follows (`blueprintsStore.forget`: the first usable blueprint shows), unsaved changes of an
  own blueprint are dropped (`ownBlueprintStore.forget`).
- A missing file (`isMissing`) has no "Löschen": there is no file; its automations still name it.

## Sharing an own blueprint

Owner 11.12. (dummy version 85, sharing questions 1–9 and A–C; handover
`Übergaben/0.17-blueprint-teilen.md` in internals). Only own blueprints are shared (imported ones and
HA's own show their origin instead), like only own themes.

**Call chain:** "Teilen" in the head of `BlueprintDetail` (left of "Verwenden", own and usable ones
only; grey with "Erst speichern: geteilt wird der gespeicherte Stand" while the draft has changes)
→ `blueprintShare.start(row, sharedText(recipe))` with a plain copy of the **saved** recipe (never the
draft) → `StudioDetail` shows `BlueprintShare` in place of the blueprint → the store sends the text to
`POST /api/blueprints/check` (the check of "Blueprint holen", lane for texts from outside: the round
trip) → the page lists `privateBitsIn(recipe)`, shows the text read-only in the `CodeEditor` with the
lines of open findings framed (`linesOf`), the four fields of "Identität", and what stays at home →
"Kopieren" (`navigator.clipboard`; closed: the text is selected for Ctrl+C and a line says so) or
"Exportieren" (`downloadText`, `<file>.yaml` without the folder, `sharedFileName`). Nothing is sent to
HomeAce's backend but the check; nothing is written.

**Findings** (`core/blueprints/recipe/privateBits.ts`): fixed entity, device, area, floor and label IDs (in
the flow, in defaults of ingredients, quoted or `states.x.y` in formulas), `person.*`, `zone.*` but
`zone.home`, a registry ID (32 hex) under `entity_id` (device blocks keep those), helpers in place of a
value (`at`, `after`, `before`, `above`, `below`, `state` of an input helper; R36-7: before, "Teilen" said
"Nichts Persönliches gefunden" for `at: input_datetime.weckzeit`), `notify.mobile_app_*`, `webhook_id`, addresses (shown without query), coordinates, and
(review 16.12., finding 4, `privateContacts.ts`) every other notify service but HA's general
`notify.notify`, `notify.send_message`, `notify.persistent_notification` ("Eigener
Benachrichtigungsdienst"); contacts ("Kontakt"): any text or number under `target`, `chat_id`, `to`,
`email`, `phone_number` … inside a step's `data` (an entity ID there stays an entity), and e-mail
addresses and phone numbers (`+49 …`, or a leading 0 and at least eight digits) in any text or words
(every part of the e-mail pattern bounded, so the search stays linear, counter-review G13);
the short scene step `- scene: scene.x`; an entity ID of any of HA's entity domains wherever it
stands as a whole value (`fan.bad` under `variables`; a file name like `snapshot.jpg` is none). And
keys: values under key names like `token` / `password` / `api_key` / `code` (`pin` only with three digits or
more), keys in an address's query,
`Bearer …`, and long runs mixing letters and digits (at least 24 characters, 4 changes between
letters and digits, so names made of words stay out). Also the words of the blueprint, of its sections and of its
ingredients, and the author. **What an ingredient brings along**: its default and the options of
a selection are judged like a fixed value at every place the ingredient stands (`!input`, the variable formulas read
it by, a text that puts it out), and by the ingredient's own key and `type: password`; the options never by the key.
The name of an action is no thing there. `sun.sun` and `zone.home` never. Keys first, at most 100, the rest counted ("Und N
weitere", one "So mitgeben" for them). Action names are no things (`light.turn_on` never counts).

**Each finding is decided** (questions 2, 3, 9, B, C): "Zur Zutat machen" for a default or the words
of an ingredient (its window) and for a fixed value (its tile's window with "Fest / Optional /
Pflicht"); "Zur Stelle" for an action name or a formula (the step is framed, changed in the flow
editor; "Aktionsname als Zutat" is a later point). Both close the page and jump on the recipe page
(`shareTargetOf`, `RecipeView.goTo`, taken by `BlueprintDetail` from `blueprintShare.jump`). "So
mitgeben" lets one go on purpose; a key then gets a red line in the finding, no window.
"Zurücknehmen" opens it again. Decisions are never kept: they belong to the open page and the text it
shows; leaving, another blueprint or a new saved state starts over. Copying and exporting stay grey
with the reason in the action row until every finding is decided and the check has taken the text.

**Card "Identität"** (question 6 and A): `OwnIdentityCard` in "Blueprint daraus machen" and at the top
of the tab "Zutaten und Ablauf" of every own blueprint: name, short explanation, author and source
link; all plain text with the limits of `IDENTITY_MAX_LENGTH`, empty unless typed (never the HA user
name). A change goes through the save line ("Autor geändert", "Quelle geändert") and makes a new
version; the file keeps its name. The source is taken as an `http://` or `https://` link
(owner 15.12.: one rule for every source link), stored without user, password, query and fragment
(`ownSourceUrl` on `storedSourceUrl`); while typing the field says what will be stored, any other
text locks saving with the reason. The backend cuts it again when it reads the recipe and refuses a
sent source that is no http(s) link on `POST` and `PUT /api/blueprints/own` (`requireOwnSourceUrl`,
`400 VALIDATION_FAILED` on `recipe.sourceUrl`). It goes into the file as `source_url`, so a shared
file can later be updated (HA's re-import, pool #22).

**Round trip:** `backend/src/blueprints/check/share-round-trip.spec.ts` sends every demo blueprint
and fixture through `sharedText` and back through `checkBlueprintText`: same tree, same text, no
HomeAce mark, folder or version. The demo has three own blueprints for it: "Evening light" (nothing
personal), "Door left open" (a phone, a sensor in a formula, an address with a key) and "Movie night"
(one fixed lamp, `light.living_room_floor_lamp`: for the sharing clip of the tutorial page). A fourth,
"Dimmer remote" (`demo/dimmer_remote.yaml`), is an imported one with an event entity, a light and a
step size: for trying to use, export and fetch a blueprint again ("Gibt es schon").

## Rules

- **Dragging while filling in (0.17-Fund 2).** A row of the list goes onto a tile in addition to the
  click, with the same value a click gives (`tileDropFor`: a single field takes it instead, a list
  adds it, a value tile takes a helper as the recipe uses it). The value flashes in the tile and the
  page does not move (Fund 36); letting go marks no tile, so the list keeps the tile marked before,
  its search and filter (Fund 28). Only
  a click on a tile marks it and switches the list to "Passt zu: …". Two drag kinds: an entity row is
  `DRAG_KIND.entity` like a row of the entity list (a flow, a folder or an area takes it there too);
  a device row is `DRAG_KIND.device`, by its device ID, and only a tile of a device field or of a
  target takes it; an area row of a target is `DRAG_KIND.area` (0.17.3, Fund 59), only a target's
  tile takes it. Every other drop place (folders, areas, flows, scene devices, group members, the
  groups of an own blueprint, a place for own steps) refuses them by name in grey and calls nothing
  on a drop, so a device or area ID never reaches HA as an entity ID (`deviceDrag.spec.ts`).
  **In a finished entry (0.17.1, Fund 47)** the tiles of "Das brauchst du" take rows the same way:
  `useFillTileDrop` reads `fillStore.session` (the form or the open entry) instead of `fillStore.fill`,
  letting go calls `session.setValue`, so the change is a draft that waits for "In HA speichern" (and
  "Verwerfen" drops it). Rows come from the normal list: entities (`DRAG_KIND.entity`) and entries
  (`DRAG_KIND.entry`: helpers, scenes, scripts, automations count as their entity). A single field
  is replaced, a list gets one more (as filling in), a value takes a helper where the blueprint
  allows it, everything else shows the grey sign with its reason. The open entry itself goes onto none of
  its own tiles (0.17.2): "Das ist diese Automation selbst." / "Das ist dieses Skript selbst."
  (`tileDropFor` with `selfId`, `drag.why.tileSelf`); a place for own steps keeps its own sentence
  ("… kann sich nicht selbst starten."). A value that names the entry already stays. A click on its row
  in the fill list does the same since 0.17.3 (Fund 97; before, it put it in without a word): the row
  is pale with "diese Automation", the click puts nothing in and says "Das ist diese Automation
  selbst." in place of the second line, a stored value on itself is not taken out
  (`useSlotList.blockedOf`). Tests: `EntryTileDrop.spec.ts`, `BlueprintFillListSelf.spec.ts`, click
  case 112.
  **A target keeps all of its keys (0.17.1, review finding 1):** a click and a drop change one ID under
  one key; the others, `floor_id`, `label_id` and `exclude` stay as HA has them, as a list or a text
  (`targetWith`, `targetWithout`). Before, an area came back as an entity and a label was gone.
  **Areas and devices are rows of a target (0.17.3, Fund 59):** the tile asks for "Entitäten, Geräte
  oder Bereiche", and a target with a lamp and an area could only be emptied as a whole with "×". The
  list offers them like entities (`thingCandidatesFor` in `targetCandidates.ts`): the same row
  (`FillListRow`, an area with the marker symbol of the navigation and "Bereich" as its second line, a
  device "Gerät · Bereich"), ticked when the target names it under its own key (`hasThing`), a click
  takes it out or puts it in (`withThing`, `withoutThing` with the row's kind), the same counts in the
  navigation and the heads, dragged onto the tile (`DRAG_KIND.area`, `DRAG_KIND.device`; every other
  drop place refuses them by name: "Ein Bereich passt nur in eine Kachel"). In every group the area
  comes first, then its devices, then the entities; an area lies in no folder ("Küche · ohne Ordner"
  in the view "Ordner") and in its own area. What fits follows HA's picker: a device fits the device
  filters and, with entity filters, has an entity that fits one; an area has a fitting entity or
  device; without filters all. One point differs on purpose (0.17.3): a group without a device class
  of its own fits a filter by class when all its members do ("Groups fit by their members" below);
  HA's picker does not offer it. So an area whose only fitting thing is such a group fits a target
  too. An area or a device of the same kind and another class (a room with only a presence sensor for
  "Bewegungsmelder") stays under "Passt eigentlich nicht", on request, and the marked tile takes it
  anyway; one of another domain stands nowhere (see "Another kind" below). **What has no row is named, never dropped:** floors, labels, what the
  target leaves out and IDs the home does not know stay in the value; a line over the rows says so:
  "Steht auch im Ziel, hier ohne eigene Zeile: Etage „Erdgeschoss“, Label „Nacht“. Es bleibt drin, bis
  du das Ziel mit „×“ an der Kachel leerst." (`useTargetRest`, with the flow's words for floor, label,
  area, device and "ohne"). **`all` and `none` stand alone here too (0.17.3, Fund 102, rule of Fund
  64):** a click in the list or a drop on the tile that puts an entity in takes HA's word `all` or
  `none` out (`withEntityId` in `targetValue.ts`, used by `targetWith` and `withThing`; HA accepts
  them only alone), a word put in replaces the entities. Dragged, the sign says so before letting go:
  "Loslassen: in „Light“ ersetzen", not "hinzufügen" (`holdsMatchWord` in `thingDrop`). The line names the word as the entity
  picker does, with the same grey addition (and since Session 140, owner 22.12., every tile that names a
  target and its default say the same word: `matchWords` in `targetNameList` from `useThingText`): "Im Ziel: „Alle Entitäten“ (steht nur allein, eine
  andere Auswahl ersetzt es)." (`blueprints.fill.list.targetWord`, `picker.matchWords`,
  `picker.alone`), before the rest sentence. Tests: `BlueprintFillListTarget.spec.ts`, `targetCandidates.spec.ts`,
  `deviceDrag.spec.ts`; click case 134. Empty keys are not written; a target is empty only when none of
  the five names anything (core `isEmptyFor`: the form, the tile, the sign "einsetzen" or
  "hinzufügen", `planFor`). The tile names every key by name, a label and a floor with names of their
  own (a label may have the ID of an area), and "ohne …" for `exclude`. Tests: `targetValue.spec.ts`,
  `FillValue.spec.ts`.
  **What does not really fit (Fund 44):** a click in the list puts in a row under "Passt eigentlich
  nicht" (a presence sensor of the class "Anwesenheit" does not fit "Bewegungsmelder"), so
  the **marked** tile takes such a row by dragging too (`tileDropFor` with `isMarked`, result
  `isMisfit`; the sign says "Loslassen: trotzdem in „…“ einsetzen / ersetzen / hinzufügen"). Every
  other tile refuses it as before ("Passt nicht zu „…“"), as does a device on an entity field and the
  other way round, "Ist schon in …", and a row the home does not know.
  **Another kind (0.18, owner 25.12. and 26.12.; finding of 0.17.3-test1: a CPU sensor went into
  "Bewegungsmelder" with "trotzdem", HA does not check the filter on saving and the automation never
  runs):** only **another domain** is refused; the rule of 23.12. for groups stays. One rule in
  `utils/blueprints/fillFit.ts`: a thing is `FIT.near` when it fits the filter once everything but
  the domain is left out (`domainOnlyOf`: device class, integration and supported features of an
  entity filter; integration, maker, model and the same on the entity filters of a device filter),
  else `FIT.other`. Near: the same domain with another class (presence for motion), another
  integration (an MQTT light for "Licht, nur ZHA"), a device of another maker or integration (a
  Shelly plug for a "mobile_app" device); a group without a class whose members are not all of the
  class, or whose members HA does not show; a device with an entity of that domain; an area with
  such a thing. Near goes under "Passt eigentlich nicht" and into the marked tile "trotzdem", with
  the triangle at the tile. Another kind: another domain (`sensor.cpu`, a light group), a device
  without an entity of the domain asked for, an area with nothing of it. A filter that names no
  domain and nothing else has no near at all.
  Another kind stands nowhere in the list (`rowFitOf` gives `isOther`; `split`, in `fillFit.ts`,
  puts it into `otherKind`, which shows no rows) and every tile refuses it, the marked one too
  (`thingDrop`, refusal `otherKind`). Its grey sign names what is asked for where the field has a
  word (`thingWordKey`): "Passt nicht zu „Motion sensor“: gesucht ist ein Bewegungsmelder" (a field
  of several: "gesucht sind Lampen"; `drag.why.tileMisfitWanted`, `tileMisfitWantedMany`), else
  "Passt nicht zu „…“". The other refusals keep their words. **A value of another domain set before
  (owner 26.12., 2a)** keeps its warning at the tile (triangle, `--warn`, below) and stays in the
  list as a **ticked** row under "Passt eigentlich nicht" with the same triangle (`FillRow.isOtherKind`,
  `split` gets `isKept` from `useFillPick`: what the value holds; `FillOthersRows.vue`,
  `FillListRow.vue`), and a sentence under the heading says why (`blueprints.fill.list.otherKindKept`).
  A click takes only that value out; then its row is gone and it cannot be ticked again. "×" at the
  tile still empties all. Saving still never depends on fitting. **A search that finds only another
  domain (2b)** says so in the grey line under the search, styled like "Nicht gefiltert"
  (`useOtherKindNote`, `data-fill-other-kind`): "„CPU Temperature“ ist ein Temperatursensor, gesucht
  ist ein Bewegungsmelder."; several: "„…“ und 2 weitere Treffer sind von anderer Art, gesucht ist …"
  (plural, ru three forms); a domain without a word: "ist von anderer Art"; a field without a word:
  "„…“ passt nicht zu „Melder“." (`blueprints.fill.list.otherKind.*`). No line while the search is
  empty or anything fitting is shown.
  **Every way that fills a thing tile** (sweep of 0.18) follows the rule: the click in the list (it
  shows only what may go in; `useFillPick`), dragging a row of the list or an entry or entity of the
  normal list onto any tile (`useFillTileDrop`), both while filling in (A3) and in a finished entry
  (A4); the suggestion for an area takes only what fits (`prefillForArea`). Nothing else puts a thing
  into a tile: no context menu does, the window of an ingredient (`IngredientWindow`) types values and
  defaults but picks no thing, "Je nachdem" picks the entity of a condition, not the value, and a
  fixed value of an own blueprint is edited in the flow editor. Tests: `fillFit.spec.ts`,
  `tileDrop.spec.ts`, `targetCandidates.spec.ts`, `fillValues.spec.ts`,
  `useFillTileDropMisfit.spec.ts`, `useOtherKindNote.spec.ts`, `BlueprintFillListOtherKind.spec.ts`; click case 182. Under the heading "Passt
  eigentlich nicht" a quiet line gives the reason (`FillOthersNote.vue`: "Gesucht ist ein
  Bewegungsmelder. Diese hier führt Home Assistant nicht so, auswählen geht trotzdem."; "Gesucht
  sind Lampen. …" for a field of several; the word is `thingWordKey`). Where only "Entität" or
  "Gerät" would be left to say (several domains, only an integration, a field for devices or areas)
  it is just "Diese hier führt Home Assistant nicht als passend, auswählen geht trotzdem."
  **Groups fit by their members (0.17.3, Fund 105; owner 23.12.: "alles tun um es zu vermeiden aber
  ein willentliches setzen zulassen"):** a group made in HA's interface has no device class, so until
  0.17.2 it never fitted "Bewegungsmelder": it stood under "Passt eigentlich nicht", only the marked
  tile took it, and once set its tile said "passt nicht zu dem, was erwartet wird". Now a group
  without a class of its own counts as what **all** its members are. Per filter of an ingredient
  (`{ domain: binary_sensor, device_class: motion }`):
  1. Kind and integration are checked on the group itself, as before (`matchesEntityFilter`): a
     light group never becomes a motion sensor, and "only integration ZHA" takes no group (its
     integration is `group`). Only the **device class** comes from the members.
  2. A class of its own ("Anzeigen als" in HA) decides alone: the user said what the group is.
  3. Without one it fits when it has at least one member HA runs and **every** such member has one
     of the classes asked for. A member without a class, or with another one: it does not fit.
  4. A group inside with a class of its own counts with that class; without one its members count
     (each group once, so a circle ends by itself).
  5. Members HA does not run (deleted, disabled: no state) are left out, a disabled group inside
     too; with none left (an empty group) it does not fit.
  6. While HA shows no members (the whole group is unavailable or disabled, or a group inside it is
     unavailable) nobody can tell: the group is not offered (it stands under "Passt eigentlich
     nicht", the marked tile takes it), but one that is set already is never called wrong.
     **Known limit:** a group from YAML without a registry entry (no `unique_id`) that is
     unavailable is known by nothing as a group (no members at it, no `platform`), so point 6 does
     not reach it: it counts as a plain entity without a class, and one that is set gets "passt
     nicht" until it is back. Nothing can be done about it (`group-classes.spec.ts` pins it).

  The rule is one function for both sides: core `classFits` (`import/groupClasses.ts`), called by
  `matchesEntityFilter`, so the fill list, the counts of the navigation and "Überall zeigen (n)", a
  drop on any tile (no "trotzdem"), the area rows of a target, the suggestion when opening with a
  room (`prefillForArea`: a sensor and a fitting group in the room are two candidates, so nothing is
  suggested; the group alone is suggested) and the backend's warnings all answer the same. The
  members' classes travel as `memberClasses` on `EntityFacts` and on the entities of
  `GET /api/entities`: a list for a group (`null` in it for a member without a class, `[]` with no
  member left), `null` while HA shows no members, left out for everything that is no group. The
  backend works them out once (`groups/group-classes.ts`, `groupClassesOf`, a stack and a set of
  what was seen, never a recursion) from the list HA shows at the group (attribute `entity_id`, its
  stored setting, whatever the members report right now) and hands the same answer to both outputs
  (`toEntityOptions`, `toHomeFacts`). `groupFitOf` (`import/groupFit.ts`) says what the members did:
  `byMembers` (fits, and only because of them), `notAll` (only the class is missing and not all
  members have it), `noMembers` (only the class is missing and no member HA runs is left), `open`
  (only the class is missing and HA shows no members), else `none`. The form checks a set value with `entityPasses` (`entityFits`, or `open`), so a group nobody can tell
  of gets no `wrongKind`; offering, counting and dropping use `entityFits` and leave it out.
  **Saving never depends on fitting** (rule of 21.12.): "does not fit" is the field state `wrong`,
  the backend returns it as `warnings`, `canCreate` only asks for missing required values.
  **Every warning line on a tile has the triangle** (`mdi-alert-outline` before the line,
  `TileNote.icon`, the line in `--warn`): a value with a problem (`wrongKind` and every other code
  of `blueprints.fill.problems`, one source `utils/blueprints/problemNote.ts` for the filling in
  and an entry's values) and a place that leaves "Wiederholen, solange" without a condition
  (`RecipeTile.shownNote`, also while looking at or editing an own blueprint). The `--warn` frame
  comes from the tone `wrong` alone (a value that does not fit), never from the triangle, so the
  place without a condition gets no frame (counter-review 235, finding 8). The accent frame of a
  marked tile wins, sign and line stay (`RecipeTileMisfit.spec.ts`). Lines that are no warning
  ("Vorschlag: …", "aus dem Helfer, gerade …", the author's words) stay grey without a sign.
  **The members' classes are as fresh as the entity list**, and three things read it again for
  them: saving a group's settings in HomeAce (`groupDraftsStore.sendEdit`, once HA has them, with
  or without blueprint values open); the live signal `groups` while blueprint values are open (a
  form, or a finished entry's tiles: `fillStore.session`), sent when the members of a group or a
  device class may have changed in HA, never for a value alone; and blueprint values opened after
  such a signal, once (see [live-updates.md](live-updates.md)). The fill list, the tiles' hints
  and drops follow without a page reload. Only an event the browser never got (stream down, tab
  frozen) still needs one.
  **A form makes up for such a signal before it suggests anything** (`blueprintFillStore.start`
  awaits `lookups.catchUpGroups()` beside the devices, then `prefillForArea`; the button "Verwenden" shows the wait sign meanwhile,
  `blueprintFillStore.isStarting` from `BUSY_KEY.fillStart`): the suggestion
  for an area is worked out once, when the form opens, so a read that starts only after the form
  is there would come too late for it. Before, a group that got a door contact in HA while no
  blueprint was open was still suggested, and a moment later its tile said "passt nicht zu dem,
  was erwartet wird". `setArea` suggests again while the form is open, when the signal is read at
  once. Test: `blueprintFillStart.spec.ts`.
  **The list says where it differs from HA** (`utils/blueprints/groupNotes.ts`, `groupNotes` of
  `useFillPick`), only when such a group is in it: over the rows, in `FillListHelp.vue`, "Gruppen
  stehen dabei, wenn alle ihre Mitglieder passen. Home Assistant selbst bietet sie hier nicht an."
  (a group with `byMembers` among what fits); under the reason of "Passt eigentlich nicht", in
  `FillOthersNote.vue`, "Eine Gruppe steht hier, wenn nicht alle ihre Mitglieder passen." (a group
  with `notAll` there) and "Eine Gruppe steht auch hier, wenn sie keine Mitglieder hat oder alle
  gelöscht oder deaktiviert sind." (a group with `noMembers` there: empty, or every member deleted
  or disabled; the first sentence would not be true of it). The way out stays as it was: a group
  with another member (two motion sensors and a presence sensor) does not fit, and the marked tile
  takes it "trotzdem". Tests:
  `groupClasses.spec.ts`, `groupFit.spec.ts`, `form.spec.ts`, `group-classes.spec.ts`,
  `home-facts.spec.ts`, `groupNotes.spec.ts`, `tileDrop.spec.ts`, `EntryTileDrop.spec.ts` (guard for
  Fund 105: a group helper from the normal list onto a tile that is not marked is taken or refused
  in grey, never silent), `BlueprintFillListSelf.spec.ts`, `FillOthersNote.spec.ts`; reading the
  classes again: `live-events.spec.ts`, `live.service.spec.ts`, `useLiveUpdates.spec.ts`,
  `GroupSettingsView.spec.ts`; click case 165.
- **A blueprint onto a folder (0.17-Fund 4, dummy A3 version 38).** A usable row of `BlueprintList`
  drags as `DRAG_KIND.blueprint` by its key. A folder of the navigation lights like for entries and
  says "Loslassen: in „…“ ausfüllen"; the drop opens the blueprint and fills it in like
  "Verwenden", the folder in the card "Ort" (`useFillFrom`). Nothing reaches HA before "In HA
  anlegen". A blueprint that fails the check stays open and says why. Every other place (areas,
  "Ohne Kategorie", flows, scenes, groups, the groups of an own blueprint) refuses it in grey and
  never treats the key as an entry.
- **Moving steps (0.17.0, Fund 14, owner F4).** In the flow of an own blueprint a block moves like in
  an automation: grabbed at its head, into a list of its kind ([flow-editor.md](flow-editor.md#moving-blocks-0170-fund-14)),
  or "⋮ → Verschieben nach …"; a place for own steps moves like a step. A value chip that drags
  itself into the recipe stays its own handle. While filling in, the steps of a place move within
  that place only; the groups of the recipe and the fill tiles refuse a block by name (the tile of a
  place too, Fund 26).
- **"Aus Blueprint …" (0.17, owner 08.12.).** No button of its own (the dummy A3 version 38 has one
  in the list head): a line in "+ Neu" of the list and in a folder's context menu, right under
  "Unterordner anlegen". Both open the same step, the next step of the one context menu
  (`contextMenu.replace`, like an entity's second step in a flow; from "+ Neu" a menu at the
  button, like "⋮"): the blueprints in the groups of the Blueprints page, a usable one with its kind
  ("Automation", "Skript"), an unusable one grey with why ("Datei fehlt"). A pick fills it in like a
  blueprint dropped onto the folder (`useFillFrom`), the folder in "Ort"; outside a real folder
  ("Alle Einträge", filters) without a folder, like "Verwenden". With a folder the filling starts
  with "Überall" (owner 09.12.: „start ist überall“): `useFillFrom` puts the navigation on "Alle"
  (`blueprintFillStore.showEverything`) when it pointed at a folder or an area, so the list shows
  everything that fits, not what the target folder holds; pages that show everything anyway
  (Blueprints) stay. The same for a blueprint dropped onto a folder. An area on the left narrows as
  usual. Left without creating, the navigation goes back to where it pointed, unless one looked
  elsewhere meanwhile (`navigationBefore`); created, the page opens the new entry in its folder as
  before. A finished entry opened in its folder (A4) keeps the navigation. A blueprint that fails
  the check opens on the Blueprints page and says why. While a filling is open the folder line is
  grey ("Erst das offene Ausfüllen abschließen"). `composables/blueprints/useFromBlueprint.ts`,
  tests `useFromBlueprint.spec.ts`, click cases 43 and 45 (internals).
- **A long fill list (0.17-Fund 5; order and heads 0.17.1, Fund 53, owner 20.12.).** Past
  `LONG_FILL_LIST` (12) fitting rows the list has heads (`ListGroupHead`: arrow, line, count; folder
  names as in the normal list, "House › Terrace"; things in no folder carry the name of their area and
  "· ohne Ordner"). The order goes from the inside out and follows the navigation's view
  (`layout.navMode`), starting at the automation's own place (the card "Ort" while filling in; folder
  and area of a finished entry; `useFillHome`). **Ordner:** own folder, its subfolders, things without
  folder of the own area, one level up (what lies directly there, then the neighbour folders), the next
  level, the other folders by name, last things without folder by area, "Ohne Bereich" at the end.
  **Bereiche:** own area, the other areas by name, "Ohne Bereich" last. With a folder or area chosen on
  the left the list stays inside it, with the same order; when the own place is not inside the folder
  it starts at that folder. A device stands once, in the folder of its entities that is nearest to the own place (without
  one in the deepest; under "Ohne Ordner" in none). A group by folder shows the area in the row, a
  group by area does not. The count in a head is the whole count even when the list was cut. "Gehört
  zu keinem Raum" has the same head. Up to 12 rows: the same order without heads, the area in the row.
  Heads are open at the start; a search opens all, each can be folded again, a new text opens all
  again and once the search is cleared the state before is back, the same rule as the normal list
  (`useGroupFolds`, shared with `useListGroups`). What the user folds stays folded until another tile
  is marked (the rule "Opened by the app" of [../ui/layout.md](../ui/layout.md)). Sorted first, then cut to 150 (`limitGroups`), so the own place
  never falls away. Scripts, scenes and value helpers stay first inside a group. No filter bar: the
  navigation narrows, and the hint names both views ("Ordner oder Bereich links wählen grenzt ein.").
- **The filter line (0.17-Fund 7, owner 09.12.).** Right under the search, always while the list
  offers things or helpers, one quiet line says which filter the navigation sets, styled like the line
  of an open group that hides what cannot join it (`EntryListHead`): "Gefiltert: Bereich „Dachboden“
  · Überall zeigen", "Gefiltert: Ordner „Licht“ · Überall zeigen", under "Alle" (and pages like
  Blueprints) "Nicht gefiltert · Ordner oder Bereich links wählen grenzt ein." (the Fund 5 hint, shown at
  any length; the same words in both views, 0.17.2). "Überall zeigen" is the way of the button under "Hier passt nichts": the navigation goes to
  "Alle", the target folder stays. "Passt zu: … ×" above is unchanged. Tests
  `BlueprintFillList.spec.ts`.
- **Gate.** Size ≤ 1 MB first. Then a fresh copy of plain JSON: no class instances, no `__proto__` /
  `constructor` / `prototype` keys, depth ≤ 60, ≤ 50 000 values (`MAX_TREE_NODES`; of 178 real
  blueprints the largest has 11 442), texts ≤ 100 000 characters, no text or key with half a
  character pair (a lone surrogate: HA reads it but cannot write it again, `isWellFormedText`), every
  `!input` exactly `{ "!input": "name" }` with a name of `A-Z a-z 0-9 _ -`. Then the schema with
  allow-lists (header, `homeassistant`, inputs, sections, top keys per domain), selectors with exactly
  one kind, no input twice, no `!input` without a definition. Name, description and author are plain
  text: control and direction characters removed, and only real HTML tags
  (`core/blueprints/import/htmlTags.ts`, `stripTags`, finding 13 v2). A finding is looked for in a normalized copy (NFKC, so
  "＜" is "<"; `&lt;` `&#60;` `&#x3c;` decoded, also without ";"; zero-width and soft hyphen
  dropped; lower case) and cut out of the original, so the rest stays as written: "<", optional
  "/", a letter, and the tag name read on as a browser reads it, up to white space, "/" or ">"
  (counter-review G3: `<x_y onclick=…>`, `<a=1 …>` are tags; no space after "<": "< script>" is
  no tag); `<!--…-->`, `<!…>`, `<?…>`. A tag with its ">" on the same line is a finding; with its
  ">" on a later line only when an "=" stands before the ">" (`<div`, line break,
  `onmouseover=…>`) or its name is script, style, iframe, object, embed, template, svg, math, img,
  link, meta, base, form or input. One without any ">" is a finding only with one of those names
  or an attribute with "=" on the line (`<img src=x`, `<a href=…`; finding 13 v3); then it goes to
  the end of its line, else it stays ("Lux<Schwelle und Bewegung", "a<b c"). `<https://…>`,
  `<http://…>` and `<mailto:…>` without white space or quotes stay as links unless a "/on…" or
  "/style" with "=" in them makes an attribute; `<javascript:…>` goes. script, style, iframe,
  object, embed and template go with their content (unclosed: to the end of the text; embed then
  only its tag). Jinja (`{{ }}`, `{% %}`, only with its end) is left alone but for those six only
  in a formula (`isTemplate`, the action name of a step); in names and descriptions it hides
  nothing. Cutting may join a new tag (`<<b>script>`): the search runs again, at most
  `MAX_TAG_PASSES` (8) times, then every "<" and ">" goes. Stays: "Lux < 30 und Bewegung > 0",
  "a<b", "x <= 5", "<3", "a < b > c", links, arrows. Every pattern is a forward scan
  with remembered searches (the test counts the steps for 100 000 "<"); texts over 100 000
  characters are cut first. The preview says what went, see `ImportCutNote` above;
  `source_url` only http(s), without user,
  password, query and fragment (`storedSourceUrl`). The backend runs
  the gate again before it saves anything.
- **HA only gets what HomeAce wrote.** The original text is never passed on: HomeAce writes the YAML
  again from the checked tree. What the user saw is what HA runs.
- **Read YAML like HA.** HA reads with PyYAML (YAML 1.1 rules). The parser in the backend must resolve
  plain values the same way: booleans only `yes/no/true/false/on/off` (any case form HA knows), `y` and
  `n` stay text; an int has no leading zero (`0123` is octal, `089` is text); sexagesimal ints start
  with 1–9 (`1:30` is 90, `00:00:15` and `07:00` are text); a float needs a dot and an exponent needs a
  sign (`1e5` and `1.5e3` are text, `1.5e+3` is 1500); a block scalar at the end of a file without a
  final line break keeps no line break. Dates (`2024-01-02`) become date objects, which the gate
  refuses. Measured against HA's own loader on 616 community files: same reading for all.
- **A key may be a number** (`levels: { 0: 5 }`, also `on`, `null`, `1.5`; 0.18, Fund 177): `levels[0]`
  finds it only as one, and a JSON tree has text keys alone. "Blueprint holen" therefore reads two
  trees: the plain one for the recipe and all HomeAce shows, and one with such keys marked
  (`exactTreeOf`), from which the YAML for HA is written without quotes and read back. Marks never leave
  the worker. Refused with `keyNotText` and the line: `1` beside `"1"`, a date, an anchor at the key.
  Only a text has this: what HA hands back (installed blueprints, automations) is JSON, there a number
  is a text already and cannot be told apart. So an automation with such keys loses them in "Blueprint
  daraus machen". Tests: `exact-keys.spec.ts`.
- **The reader takes nothing else** (`ha-yaml.ts`, library `yaml` 2.x): every tag but `!input` (also
  `!!str`), a `%TAG` directive, `%YAML` other than 1.1, a key twice in one mapping (checked in one
  pass with a set per mapping; the library's own `uniqueKeys` compares every pair, 30 000 keys took
  20 s), more node marks than `MAX_TREE_NODES` (colons, commas, brackets and list dashes) or more
  lines than `MAX_LINES` (40 000; the longest real one has 11 135), both counted before parsing,
  because reading costs time per node and per line, a mapping or list as a key,
  more than one document, more than 1000 anchors and aliases (counted roughly before parsing: the
  library looks each alias up among all anchors, 15 000 ran past the time limit), and more aliases
  than `MAX_ALIAS_COUNT` (100 by the library's weighting; the most demanding of 626 community files
  needs 3) refuse the file. A problem names line
  and column, never the text. When an update of the library changes its YAML 1.1 rules, `pyYamlTags`
  throws and every check fails closed (a test names it).
- **Characters HA reads otherwise refuse the text** (`HA_UNSAFE_TEXT`, before parsing): NEL
  (U+0085), LS and PS (U+2028/9) and a carriage return without a line feed are line breaks for PyYAML
  but not for the library, so HA would see other keys and tags than the check; C0 and C1 controls,
  DEL, U+FFFE/F and lone surrogates PyYAML refuses; a BOM only at the very start. As escapes inside
  double quotes (`\N`, `\L`, `\P`) they are text and pass. Real blueprints have none of them raw.
- **A body's shape is counted before it is read** (`blueprint-body-shape.ts`, the JSON parser's
  `verify` hook in `main.ts`, only for `/api/blueprints`): at most 100 deep, 60 000 values and
  5 000 keys in one object (`BLUEPRINT_BODY_SHAPE`); beyond, `413 PAYLOAD_TOO_LARGE` like a body
  over 4 MB, in a few milliseconds. Reason: the global ValidationPipe walks every body before any
  handler, also fields nobody asked for, and class-transformer's time grows with the square of the
  keys of one object (10 000 keys 0.14 s, 50 000 keys 2.1 s, 100 000 keys 7.5 s on a desktop PC; in
  lab 12a 100 000 keys stopped the whole app for 14 s). Depth is never stricter than the later checks
  (a recipe 60 deep, a value 20 deep); the values leave room for a full recipe (50 000) and its
  wrapper (only values of more than 12 inputs with 5 000 parts each, which nothing real has, would
  pass the later checks and not this one). The keys per object are stricter
  on purpose: the recipe check counts only all values, so an object with 5 001 to 50 000 keys would
  pass it; real blueprints have at most 195 (178 community files, aliases written out: at most 31 456
  values, 43 deep; all 178 pass as text and as recipe). With it the slowest body allowed takes under
  1 s instead of about 2.8 s.
- **The check runs apart** (`run-in-worker.ts`): its own worker thread, 8 s, 128 MB heap, 4 MB stack,
  at most two at once per lane (`429 BLUEPRINT_BUSY`): texts from outside, recipes the frontend
  sends (own blueprints) and installed blueprints each have their own, so nothing a client sends
  keeps the list from opening blueprints. An installed blueprint is checked once per content
  (`check/installed-check-cache.ts`: domain, path and a hash of what HA handed back; 200 files,
  24 MB): opened again unchanged it costs no place, a changed one is checked in full, and a second
  request for the same content waits for the running check. A time limit or a broken-off worker is
  not kept. At the time limit the worker is ended and the file refused
  (`timeout`). Within the limits a check takes at most about 2 s on a desktop PC; the largest real
  blueprint (685 KB, 11 442 values) takes 0.36 s. The written YAML is measured before it is read
  back, so a text that grows too large when written is refused without the second read.
- **Reading an installed blueprint with `visible`:** see [Inputs shown only when
  (`visible`)](#inputs-shown-only-when-visible-ha-202611).
- **Write YAML like HA reads it.** `writeYaml` leaves a text plain only when it is a word, an entity ID
  or a sentence without YAML signs, and not a reserved word; everything else is in double quotes.
  Numbers with an exponent get a dot and a sign (`1.0e+21`). Texts over several lines become literal
  blocks (`|`, `|-`, `|+`), quotes where a block cannot hold them: every carriage return and every
  `HA_UNSAFE_TEXT` character, which inside quotes become escapes (`\u0085`), never raw. The check
  reads the written YAML back with the same reader, so a raw one would refuse instead of reaching HA.
  An `!input` name that is no plain name goes in double quotes (`!input "a #c"`).
  HA's loader reads all 611 written community blueprints exactly as written, and
  `blueprint/substitute` gives the same as for the originals (609 of 609 HA took).
- **Actions a blueprint calls** (`flowActions`, in every accepted check as `actions`): HA runs any
  action a blueprint names, like HA's own import. One entry per action with `count`, up to 20 places
  in the recipe's flow (`paths`) and up to 20 inputs whose default calls it (`inputs`: a default list
  of steps, or the default name behind `action: !input key`). A name counts as written (`fixed`) only
  when it is `domain.action` after lowercasing, as HA takes it; everything else (`{{ }}`, `{% %}`,
  `{# #}`, odd spellings, `service_template`) is a template, can become any action and is powerful;
  all templates form one entry. `isPowerful` also for whole domains that reach beyond devices
  (`hassio`, `shell_command`, `python_script`, `pyscript`, `rest_command`, `homeassistant`,
  `recorder`, `downloader`, `backup`, `update`, `cloud`, `mqtt`; `automation` and `script` stay
  normal) and single file actions (`camera.snapshot`, `camera.record`). `action: !input key` is the
  user's choice (`source: input`); an input with the `action` selector and no default is a place for
  the user's own steps (`source: steps`). `data`, `target`, `variables` and `event_data` are not
  walked (a notification's `actions` live there). Order: written powerful names, templates, own
  steps, inputs, the rest; at most 300 entries, `hiddenCount` for the rest, so nothing hides a
  powerful name.
- **"Schau drauf"** (`haveALook`, in every accepted check as `looks`; owner 07.12.: no new element,
  08.12.: three more lines): a webhook trigger whose ID the blueprint brings (written, or an input's
  default), worded more strongly with `local_only: false` (also from the internet); `lock.unlock` /
  `lock.open`, `alarm_control_panel.alarm_disarm`, `cover.open_cover`, `cover.toggle`,
  `cover.set_cover_position` as written actions, and the same as device actions of locks, alarm and
  covers by their `type` (also in defaults); `entity_id: all` anywhere (HA lowercases it); then the powerful actions and one line for
  formulas. Each line once. `newLooks` compares two lists by `lookKey` for "Ersetzen"; a webhook that
  now also listens to the internet counts as new. Lines, no verdict: HA runs all of it.
- **Formulas read inputs through variables** (probe14): HA refuses `!input` inside `{{ }}`. Writing a
  blueprint adds the bridges first in `variables`, or in `trigger_variables` when a template trigger
  reads it (it renders before `variables` exist). Bridges stand before other variables, which may use
  them (probe15: the other order renders 0). Reading takes them back into the ingredient.
- **The order of variables counts** (0.18, Fund 177): HA works them out from top to bottom, and an
  ingredient may read a variable above it (a text with a template as its value). Where HomeAce would
  write another order than the author, the recipe keeps the names in theirs (`variableOrder`), and a
  bridge goes below the last variable that stood above it; one not named there (made in HomeAce) stays
  first. Recipes without the field are written as before. `checkAdopt` compares variables in their
  order, so "läuft genau wie vorher" is only said when that is the same too. Measured with 621 community
  blueprints on HA 2025.8.0 and 2026.12.3: another order in 221 files (`trigger_variables`: 18) before,
  none after. Tests:
  `variableOrder.spec.ts`, `recipe.spec.ts`, `adopt.spec.ts`.
- **Value kinds per place** (probe10): a formula works in actions, waits, repeats, `for` (of a state,
  numeric_state and template trigger, not of a device's) and variables; not in a step's own
  `continue_on_timeout`, `continue_on_error`, `enabled`, `scene` and the `error` of `stop`, nor in any
  field of a device action (measured on 2025.8.0 and 2026.12.3; a formula at `enabled` ends the run on
  2025.8.0 as soon as it reads a state);
  numeric_state `above`/`below`, time `at`/`after`/`before` and a state condition's `state` take a
  helper's entity ID but no formula; `trigger_variables` and `max` take fixed values only. "Je
  nachdem" is a formula, so only where a formula goes.
- **HomeAce checks values itself** (probe8): HA takes almost anything (a lamp as a motion sensor, an
  entity that does not exist, a number out of range). Missing required values block creating; wrong
  values warn (`VALUE_PROBLEM`).
- **The automation's own keys win** (probe9): alias, description and also own triggers, conditions,
  actions or mode replace the blueprint's. Changing values keeps them.
- **Saving values ends a run** (probe11/12): HA reloads the flow, a run in progress stops. The app says
  so before saving.
- **Versions of own blueprints** (`own-history.ts`): fixed numbers, never reused; the newest lives in
  the main file, older ones automations stay on in frozen copies `<name>_vN.yaml` ("… (Version N)").
  Which version an automation runs on follows from HA alone (its `use_blueprint.path`), so nothing per
  automation is kept outside HA. At most 30 versions without a copy, and all together at most 16 MB
  (`OWN_HISTORY_MAX_LENGTH`; 400 kB in the demo, `DEMO_LIMITS.ownBlueprintHistoryLength`); one with a
  copy, the one so far and the newest never drop out. Stored next to the overlay in `blueprint-versions/` (one gzipped file per own
  blueprint, part of HA backups), in memory in the demo. Only own blueprints (`homeace/`) have
  versions; imported and HA's own follow with pool #22.
- **Each app keeps its own history, the files are shared** (0.17.3, Fund 118): `blueprint-versions/`
  lies in the data folder of each app (Stable, Preview, a DEV app), the main files and frozen copies
  in HA's blueprint folder that all of them see. An app without the history (the other one of
  Preview and Stable, a reinstall, a backup without app data) still finds the copies by their files
  (`found-copy.ts`): a file is a *found copy* of `main` only when its path is named like a copy of
  it (`copyNameOf`, the same names as `isCopyNameOf`), that main file is in HA, and its name and
  description are exactly those of a copy of that version in one of the five languages: freezing the
  texts found again (`unfrozenTexts` → `frozenTexts`) must give the file's texts letter for
  letter. A blueprint the user named "Bad v2" (`bad_v2.yaml`) carries no note and stays one of its
  own; so does a copy whose name or note was changed by hand. All of it lies in HA's own fields,
  never in a live state. Then (`requireMainHistory` in `own-main-history.ts`):
  - a found copy **never gets a history** and is never saved or adopted as a main file
    (`400 BLUEPRINT_PATH_INVALID`, like a copy on record); the list and "Aus Blueprint" fold it
    under its main file (`versionMarks` with the list's rows → `foldCopies`);
  - a main file **without a history** gets it **built from its copies**: one version per copy with
    its number, the recipe without the copy's name and note and its `copyPath`; the main file is
    the newest, numbered after the highest copy (`_v6`, `_v7`, `_v8` → 6, 7, 8 and 9, not 1);
    `isRebuilt: true`, `fileHash`, no note, no user. When each was saved is not known to this app
    (HA gives no file dates), so every built version carries `isTimeUnknown: true` (0.17.3, Fund 119,
    owner 25.12.): its `at` is the moment of building and only keeps the order, the tab "Versionen"
    and its compare dialog show "Version 6 · Zeit unbekannt" (`blueprints.versions.timeUnknown`,
    `useOwnVersionTime`), also on the newest with "JETZT"; saves in this app have their real time.
    On the words "Zeit unbekannt" a hint says why (0.18, `HintedText`): `timeUnknownOutside` for a
    version with `source: "outside"`, else `timeUnknownFile` (built from a file in HA).
    The history file takes the flag only as `true` or missing (`isHistoryOf`). Histories built by
    test builds before Fund 119 have no flag and keep showing the time of building. The same holds
    for version 1 of a main file this app sees first without copies (`start` in `own-main-history.ts`:
    made outside HomeAce, by another app that froze nothing, or after a restart without copies); a
    blueprint made here (`create`) has its real time (Leitstand 25.12., under the owner's decision for
    Fund 119). Versions
    without a file of their own (the other app's 1–5) are not known and are not made up. A copy HA
    or the gate cannot read is left out and logged (its number still counts for the main file, as
    the list marks it); of two copies of one number (`_v6`, `_v6_2`) the first path counts, compared
    as plain text (`copiesBuiltIn`: `_v6.yaml` before `_v6_2.yaml` in every locale; the list marks the
    other one `isForeign`, see below). The
    tab "Versionen" says so in the style of `trimmed` (`isRebuilt` → `blueprints.versions.rebuilt`,
    owner 25.12., Session 233 added the restart: "Diese Versionsgeschichte wurde aus den Dateien in
    Home Assistant aufgebaut. Ältere Versionen ohne eigene Datei stammen aus einer anderen Installation
    von HomeAce Studio (z. B. Preview) oder aus einer neu begonnenen Versionsgeschichte und sind hier
    nicht bekannt.");
  - what 0.17.0 to 0.17.2 began wrongly is tidied up at the first look: a history begun for a found
    copy (`isWrongCopyHistory`: untouched, its recipe carries the copy's marks) and a main file's
    history begun by itself (`isUntouchedHistory`: exactly one version, no note, no user, no copy, no
    `source`, no `fromEntityId`, not `isCreated`, not `isRebuilt`) with a found copy newer than its one
    version (`buildsAgain`; a copy of that version itself is a Fund 85 leftover the next save takes) are kept
    aside as `<name>.orphan-<day>` (`putAside`, never deleted, one log line with the reason; silent
    in the app, owner 25.12.). `isStale` is asked again inside the repository's queue, so two
    looks at once never keep the built history aside. A history with a real save is **never** built
    again; copies it does not know only fold under it with their own number (one truth for all apps:
    line 0.18).
  - **Another app's copy** (`VersionMark.isForeign`, counter-review findings 1 and 2): a found copy
    that no history here holds and the first look does not build in: under a main file with real
    saves, or the second of two copies of one number. Its number is the other app's ("Version 6" next
    to a blueprint at version 3 here), and no history of this app can move an automation from it
    (`moveFlow` would answer `400 BLUEPRINT_VERSION_INVALID`). So the head of the automation
    (`EntryBlueprintLink`) shows its version without "es gibt Version N" and without "Auf Version N
    umstellen …", but with "· andere Installation" (`blueprints.versions.otherInstallation`, a proposal
    for the owner, counter-review 235 finding 4; in a narrow column cut with "…" like "es gibt
    Version N", the tooltip has the whole line), "Benutzt von" lists its users under "Auf älteren
    Versionen" as "Ordner · Version 6 · andere Installation" but offers that button
    only when someone runs on an older version this app knows (`BlueprintUsers`: not `isForeign` and
    `number < latest`; `OlderUser.isForeign` from `foldCopies`), and the check-up leaves it out
    (`olderVersionsOf`). A copy of the newest version on record is not foreign: HA wrote it after it
    gave no answer (Fund 85), the next save takes it. The number alone cannot tell such a rest from
    another app's copy, so a copy of the newest number is taken for this app's until the next save,
    also when another app froze it with other content: its head shows "Version 6" without a note and
    "Benutzt von" offers no button for it; the next save writes its own copy beside it when the
    content differs (`OwnCopiesService.write`), from then on the other one is foreign (comparing the
    content at the first look comes later, counter-review 235 finding 2).
    The tab "Versionen" names them, read only and without buttons, in the style of `trimmed`
    (`OwnVersionsView.foreignCopies` from `foreignCopiesOf` / `foreignCopiesFor`, one more HA list
    call per look, none when HA does not list the files; counter-review finding 4):
    `blueprints.versions.foreign`, e.g. "In Home Assistant liegen außerdem die Versionen 6 und 7 dieser
    Blueprint aus einer anderen Installation von HomeAce Studio (z. B. Preview). Hier lassen sie sich
    nicht öffnen; die Automationen darauf laufen weiter." The numbers are listed with
    `Intl.ListFormat` ("6", "6 und 7", "5, 6 und 7"), each once; the form follows one version or
    several, never the count (in Russian 21 would pick the form of 1).
  - **A copy's history with saves of its own** (counter-review finding 5): someone opened another
    app's copy in 0.17.0 to 0.17.2 and saved it, so a history at the copy's path is not untouched
    (`isUntouchedHistory`: a note, a user, more than one version …; only such a one gets the log line
    below). It is never kept aside (`isWrongCopyHistory` only takes untouched ones) and never reached:
    the file is a found copy, GET and PUT answer 400, the list folds it. Its saves stay in its file in
    `blueprint-versions/`. Safety before convenience (making it editable would again let it change
    the other app's automations unseen), so the lock stays; every look at the main file logs
    `Version file of … kept, not reachable: it has saves of its own, but the file is a frozen copy of
    … (version N)`. Taking such a history over or merging it comes with line 0.18 (import and export of
    the history). `historyOfFile` takes a history that holds the file as a copy before one of the file
    itself, so a copy never stands apart again. The list marks all of this before the first look
    (`OwnHistoryIndex.isUntouched`), so "Version 9" shows at once.
  - `isCreated: true` (`create`): made in this app, never begun by itself, so a copy HA wrote
    after it gave no answer (Fund 85) is taken as its version's copy, never a reason to build the
    history again. `isRebuilt` and `isCreated` pass `isHistoryOf` only as `true` or missing.
- **Changed outside HomeAce** (`OwnHistory.fileHash`): after every write of the main file HomeAce
  keeps a hash of the file as HA hands it back (HA tidies a blueprint when saving, so the recipe
  itself cannot be compared). On `…/own/plan` and `PUT …/own` a different hash means the file was
  changed outside: that state becomes a version of its own first (`source: "outside"`, label
  "außerhalb von HomeAce"; when it was changed is not known, only when HomeAce noticed, so it carries
  `isTimeUnknown` like a built version: "Version 5 · Zeit unbekannt", set by `addOwnVersion`, Fund 119; an outside version kept before 0.17.3 has no flag in its file, so `versionRow` marks every `source: "outside"` row when it is read, counter-review Session 239. Version 1 of a history 0.17.0 to 0.17.2 started at a first look keeps the time of that look: nothing tells it apart), and automations that stay keep it in their frozen copy. A hint in the
  version dialog (or above the save button) says so before saving. Histories from before 0.17.0 have
  no hash and cannot tell. A file changed so that HomeAce cannot read it (HA reports an error or the gate
  refuses it, `mainNow` → `isUnreadable`) cannot be kept as a version: the plan says so, the app shows
  "Die Datei wurde außerhalb von HomeAce so geändert, dass sie sich nicht lesen lässt. Speichern
  überschreibt sie …" (`planNotices`, kind `unreadable`) above the save line or in the dialog, and only
  then sends `allowUnreadable`; without it `PUT …/own` answers `409 BLUEPRINT_OUTSIDE_UNREADABLE`
  (review 16.12., finding 16; before, it was overwritten without a word). With the dialog open, only
  its own notices count (`saysUnreadable`), never a preview read later: a file broken in another tab
  meanwhile is refused and the plan asked again (counter-review G7).
- **A save that stops halfway leaves nothing to repeat** (review 16.12., finding 17): `PUT …/own` reads
  every automation in `stayOn` before the first write (`getBlueprintUse`; one in a YAML package answers
  `FLOW_NOT_EDITABLE` and nothing is written). The outside version is kept with the hash it was read at,
  so a retry after a failed freeze, move or save does not keep it a second time nor write a second copy.
  The hash after saving is asked twice (the check may be busy, `429 BLUEPRINT_BUSY`); when both fail
  the history keeps `UNKNOWN_FILE_HASH` (`own-history.ts`, counter-review G8): the next plan takes the
  file as changed outside and keeps its state as a version before saving over it. One version too
  many rather than an outside change overwritten without one (before: no hash, so nothing was
  noticed until the next save).
  A copy HA wrote after it gave no answer (0.17.3, Fund 85; HA froze during `blueprint/save` of
  `…_v1.yaml`) stood on no record, and the next save wrote `…_v1_2.yaml` beside it. Now
  `OwnCopiesService.write` takes the file at the copy's path when it is on no record and holds the
  same recipe (`sameConfig` of what HomeAce reads back); a file there with anything else stays as it
  is and the copy goes beside it, as before.
  A save whose answer got lost on the way (0.17.3; HA or the network away for a moment, the page says
  "… Bitte noch einmal speichern." and the dialog stays open) was saved a second time by the second
  click: a twin of the newest version, and with a full list (`MAX_OWN_VERSIONS`) the oldest version
  without a copy dropped out for it, like on every save. Now `PUT …/own` adds no version when it is
  the newest one already (`isSavedAlready` in `own/own-plan.ts`): the same checked recipe key for
  key, the same note as kept, the main file with the hash HomeAce read back after writing it, and
  nobody in `stayOn`. The recipes are compared as JSON text, not with `sameConfig`: the order of a
  mapping counts in HA (of `variables` a later one reads an earlier one, a script's `fields` are
  shown in theirs), so a recipe that differs only there is saved as the next version. Nothing is
  written for the same save, the answer is the one of a save. All the checks before it run as on
  every save. Only what is sure counts: a history without a hash (before 0.17.0),
  `UNKNOWN_FILE_HASH` or a file changed outside is saved as before, and so is a save with someone in
  `stayOn` (their move onto the frozen copy is real work).
  **Said before and after the click** (0.17.3, Fund 3): `…/own/plan` asks the same `isSavedAlready`
  (`plannedSave` in `own/own-plan.ts`, with nobody staying: who stays is picked after the plan) and
  answers `unchanged` (the newest version's number, `next` is that one, nothing drops) instead of the
  next number. The page shows above the save line „Keine Änderung seit Version 3. Speichern legt keine
  neue Version an.“ (`planNotices`, kind `unchanged`) and opens no dialog „Für welche Automationen soll
  Version 4 gelten?“, also with automations on it: nobody moves, so nothing is to pick; the first click
  shows the sentence, the next saves (`stayOn: []`, never refused for it). `PUT …/own` answers
  `unchanged` too, and the toast says „Schon als Version 3 gespeichert.“ instead of „Blueprint
  gespeichert.“; it goes by that answer, so a dialog still open after a lost answer says it as well.
  The file holds the draft then, so the save line does not say `save.remoteChanged` („Inzwischen in Home
  Assistant geändert …“, `isBehind` is false for `unchanged`), and when the plan names a newer version
  than the head shows (the page never got the answer), `useSavedMeanwhile` (from `useOwnSave`) reads what
  every save reads, the file (`blueprints.read` with `force`) and the versions (`blueprintVersions.load`):
  head „Eigene Blueprint · Version 2“ and the tab "Versionen" follow. The versions alone made that tab compare
  the new written hash with the old file and say „Die Datei wurde außerhalb von HomeAce geändert.“ (counter-review
  of Session 215, finding 1).
  Test `useOwnSaveUnchanged.spec.ts`, click case 180.
  Still open: the answer lost one step earlier, between HA and HomeAce (HA wrote the main file, its
  answer to `blueprint/save` never came): the history has no version for it, so the second click
  keeps the file as "außerhalb von HomeAce" and saves the same recipe as the next version.
  Still open: when the third of the three saves of a move fails, the description keeps a trailing
  space (`NUDGE` in `editor.service.ts`).
- **One write at a time per own blueprint** (review 16.12., finding 19): `update`, `restoreCopy`,
  `delete` and `moveFlow` run in `OwnLock` (`own/own-lock.ts`), a queue per `domain:<main file>` (a
  copy locks its main file, a flow the file it runs on). Two saves from two tabs run one after the
  other: the second finds the automations moved to the copy already and is refused with its own
  reason (`409 BLUEPRINT_ON_OTHER_VERSION`, toast "„automation.x“ läuft inzwischen auf einer anderen
  Version dieser Blueprint …"; the app plans again), never a second copy; a double click on "Rückgängig" writes the copy once.
  **"Werte ändern" takes the same lock** (0.17.3, Fund 81): `OwnLocksService` (`own/own-locks.service.ts`)
  holds the one `OwnLock` for `OwnBlueprintsService` and `BlueprintFlowsService.changeValues`
  (`forFlow`: the main file of the blueprint a flow runs on; one not own is never taken). Before,
  values saved in a second tab while the next version was saved went lost: `update` moved the
  automation onto the frozen copy with the values it had read first, and both tabs said
  "gespeichert" (`two-windows.mjs`, Session 128). Now the values wait and land on the file the
  automation runs on afterwards; when the save changed them (going along, moved forward), the guard
  of Fund 65 refuses with "Inzwischen in Home Assistant geändert …". When they landed on another
  file (a frozen copy), `PUT …/values` answers its `path` and `version` (`OwnLocksService.versionOf`)
  and the toast says "„{name}“ gespeichert, auf Version {n}." instead of "„{name}“ in Home Assistant
  gespeichert", the text of a saved flow: it names the entry, another one may be open by then (0.18;
  `useValuesSave`, `blueprints.values.savedOnVersion`); no dialog.
  **Renaming an automation or script on it waits too** (0.17.3, Fund 99): renaming writes `alias` into
  the config (Fund 104), and the move wrote the config back it had read before, so a rename in the
  same quarter second was gone while both said "gespeichert" (`two-windows.mjs`, race 4).
  `EntriesService.update` runs both steps of a new name (config, then HA's display name) through
  `FlowWriteGate` (`editor/flow-write-gate.ts`, in the editor module so the entries module needs no
  import of the blueprint module); `OwnLocksService` sets it to `forFlowIfAny` on start. A flow on no
  own blueprint, a helper, a scene, or a change without a new name does not wait.
- **Nothing drops out unannounced** (owner 10.12.): `…/own/plan` names the versions the size limit
  would drop (`dropping`), the app says so above the save button and in the version dialog, and
  `PUT …/own` drops exactly those (`allowDrop`, `withoutVersions`), else `409
  BLUEPRINT_VERSIONS_DROP_CHANGED` before anything is written. Afterwards the "Versionen" tab says
  older versions dropped (`isTrimmedForSize`). The count limit (30) drops as before.
- **Listing reads an index** (`OwnHistoryIndex`): the list marks and finding the history of a copy need
  only numbers and copy paths. The file repository reads every history once, keeps that index and
  changes it with every write.
  A history file it cannot read (empty or cut off by a power loss, or not a history) is left out
  of the index and named in the log (`Version file "…" (automation homeace/x.yaml) cannot be read`),
  never deleted or overwritten (review 16.12., finding 6: before, `GET /api/blueprints` answered 500
  for every blueprint). That blueprint then lists without its version and its frozen copies as rows
  of their own. Reading or saving its history throws `OwnHistoryBrokenError` (also for `{}` or another
  blueprint's history inside; only the content counts: an error of the file system itself, like a
  passing EACCES, is thrown as it is and never makes a history "broken", counter-review G10), which
  `ApiExceptionFilter` answers with `409
  BLUEPRINT_VERSIONS_BROKEN` and the file's name: the "Versionen" tab shows that reason in the row
  style of "Datei entfernen" with "Versionsgeschichte neu beginnen" (`VersionsBrokenNote`, after
  the app's `ConfirmDialog`), saving and deleting are refused with the same text, which names the
  way out ("erst im Tab „Versionen“ die Versionsgeschichte neu beginnen"). The way out
  (`OwnHistoryRestartService`, `POST /own/versions/restart`) has the repository rename the file to
  `<name>.broken-<day>` (never deleted, never read again: it no longer ends in `.json.gz`); the next
  look starts a new history from the main file. Frozen copies of the old history stay in HA with
  their marks, so that look finds them like the copies of a main file without a history (counter-
  review of Fund 118, finding 3, kept so on purpose: they stay manageable and automations on them
  can move on): the history is built from them, the main file numbered after the highest copy,
  `isRebuilt`; versions without a file are no longer shown. "Versionsgeschichte neu beginnen?" says
  so (`restartText`: "Die Blueprint beginnt mit ihrem jetzigen Stand neu. Ältere Versionen mit
  eigener Datei in Home Assistant zeigt HomeAce weiter, die übrigen nicht mehr. Die Nummern zählen
  dann nach der höchsten erhaltenen Version weiter.", the last sentence a proposal for the owner,
  counter-review 235 finding 6: "Bad" at version 10 with a file only for version 3 goes on as
  version 4), and the hint
  `rebuilt` names "eine neu begonnene Versionsgeschichte" beside another installation. Without
  copies the main file starts as version 1, its time not known (`isTimeUnknown`, Fund 119). A frozen copy (`<stem>_v<n>.yaml`, `isCopyNameOf`)
  of a main file whose history cannot be read gets no history of its own meanwhile: it would stand
  apart from its blueprint for good (finding 6 v2; for a main file that simply has no history in
  this app, see "Each app keeps its own history" above); a new blueprint whose name would be such a copy
  ("Bad v2" next to "Bad") is refused before HA gets its file, so retries write no `bad_v2_2` …
  (`requireNoBrokenMain` in `create`, counter-review G9); its own "Versionen" tab shows the main file's
  note, and restarting there keeps the main file's history aside (counter-review G5). When nothing
  was kept aside (another window was first), the toast says "Nichts zu tun: Die Versionsgeschichte
  wurde schon neu begonnen." (`restartedAlready`) instead of the success. The demo keeps histories
  in memory: none is ever unreadable, the restart answers `null`.
- **Moving only forward**, and the automation's state before is kept as a version of its own first
  (`closeOpen`), so it can be brought back.
- **Nothing stands still by a click** (owner 07.12.): a row whose required value the new version
  misses, or that HA would not load with it (0.17.2), is never picked; when saving it stays on the version so far, when moving "Wert eintragen …"
  leads to its tiles. Never "von Hand geändert": blueprint automations keep only their values.
- **Paths that write** (package 6), each checked before HA gets anything:
  `PUT /api/blueprints/own` (recipe in the worker; frozen copy `<name>_vN.yaml` written from the
  checked recipe again; the automations not picked move onto the copy; main file overwritten;
  `blueprint-versions/` updated), `POST /api/blueprints/flows/:entityId/move` (only forward, values
  checked against the target file; the automation's config, its state kept as a version before),
  `DELETE /api/blueprints` for a copy (HA refuses a file in use; the history forgets the copy). Reads
  only: `GET …/own/versions`, `…/own/version`, `…/own/behind`, `POST …/own/plan`, `POST
  …/flows/running`. Removing a copy is only offered, never done by itself (E3 d). Each of these
  writes makes the home snapshot read again (`HomeSnapshotService.invalidate`): which file a flow
  runs on changes without a state change in HA, and the check-up would show it up to 20 s late.
- **"Läuft gerade" at every place that writes a flow** (0.17.3, Fund 114): the list of places and the
  rule stand in [layout.md → Consistency](../ui/layout.md#consistency), row "A click that ends a run".
- **"Läuft gerade"** comes from HA's `current` attribute (a script: state `on`), asked every 5 s
  while the values page is open (`POST …/flows/running`); the live stream ignores attribute changes,
  so it is not used for this. Checked on a real HA by the HA check (08.12.). Testing it by hand:
  HA's REST `automation/trigger` answers only after the run ended, so ask while it is still waiting
  (do not await the trigger); a script's `turn_on` answers at once.
- **Values from the browser** (`blueprint-values.ts`): only the blueprint's inputs (and, when values
  change, those HA already has for an input that is gone, as long as they are unchanged: they have no
  effect, block nothing and stay until "Entfernen"; 0.18, Fund 179), plain JSON, no
  `!input` or prototype keys at any depth, ≤ 20 deep, ≤ 5,000 parts, texts ≤ 100,000 characters. An
  empty value (`null`, `""`, `[]`, `{}`) is left out, so HA takes the default instead of an empty one.
  One rule for it, core `isEmptyFor` (`import/selectors.ts`; a target counts as empty as well when it
  names nothing, `{ entity_id: [] }`): the form and its tiles, the plan before moving to a version
  (`planFor`), switching over (`adoptValuesOf`), what `visible` hides, and saving, in the browser and
  in the backend (`withoutEmptyValues` with the blueprint's ingredients; `cleanValues` knows no
  selectors, `checkValues` drops an empty target after it). So a tile never says "Vorgabe" while HA is
  sent an empty target (0.17.1, counter-review finding 6). **One exception (0.18, Fund 176):** a
  `select` with `multiple: true` whose default is not empty keeps an empty list (`isNoneChosen` in the
  same file; `cleanRecipeValues` in the backend): there "nothing chosen" is a choice of its own, and
  left out HA would run the default. The tile says "keine". Without a default (or with an empty one)
  the empty list is left out as everywhere. A click toggles one value and the list stays a list, a new
  one at the end like in HA's form; a single text stored there counts as one ticked row and becomes a
  list with the first click only. Stored values that are no option keep a row of their own. `text` with
  `multiple: true` is a list of texts: it has the YAML field (`fieldOf`), so typing never turns the list
  into one text. Tests: `selectors.spec.ts`, `selectValues.spec.ts`, `FillSelectRows.spec.ts`,
  `blueprint-flows.service.spec.ts`; click case 204. A place for own steps
  takes one step or a list of steps, each a mapping (`notSteps`); one for conditions a formula as a
  plain text as well (`conditionKeys`, core `isTemplate`), as HA does. What is inside a step is HA's
  to judge, like a step in the flow editor.
- **YAML values are read in the backend only** (point 6): the browser never parses them. At most
  32 KB, HA's YAML 1.1 rules, no tag at all (also no `!input`: it belongs to a blueprint's own text),
  no date, then the limits above. Same worker and lane as texts from outside (8 s, 128 MB). A problem
  names line and column, never the text.
- **Paths that write values** (point 6; each goes through `checkValues` → `cleanValues` with the
  slot keys, so own steps and YAML values are checked again whatever the browser did):
  `POST /api/blueprints/flows` (A3), `PUT …/flows/:entityId/values` (A4),
  `POST …/flows/:entityId/move` ("Wert eintragen …", moving forward), `POST …/flows/:entityId/adopt`
  (switching over). `PUT /api/blueprints/own` moves the automations that stay onto the frozen copy
  with the values HA has stored for them, unchanged and not from the browser. Reads only:
  `POST /api/blueprints/yaml-value`.
- **Own steps that would stop are named** (point 6): when a newer version no longer has a place with
  own steps, the dialog "Für welche Automationen soll Version N gelten?" warns apart from other
  values (`TARGET_HINT.lostSteps`) and does not pick that row at the start; "Wert eintragen …" says
  it above the tiles. Moving still works on purpose; the state before is kept as a version.
  The same holds for a new empty place where the version an automation runs on has fixed steps
  (0.17-Fund 15, B "Leer lassen"): `TARGET_HINT.emptiedSteps` ("ein leerer Platz, wo jetzt feste
  Schritte stehen"), not picked at the start (`emptiedPlaces` in `versionTargets.ts`; a place added
  next to the steps or one with the steps as its default takes nothing away and says nothing).
  **Own steps that ask for a trigger ID the new version no longer has** (0.17.3, Session 140): the plan
  reads each automation's values against the version so far (`lostAsks` in
  `backend/src/blueprints/own/own-asks.ts`, in `judgeUsers`) and the row says „„Danach“: die eigenen
  Schritte hier fragen nach „fenster_auf“. In Version 3 hat kein Auslöser diese ID, sie laufen dann
  nicht mehr. Ohne Haken bleibt sie auf ihrer Version.“ (`TARGET_HINT.lostAsks`), not picked at the
  start, like `lostSteps`. Asking = an "Ausgelöst durch" at any depth (also in "Je nachdem", "Wenn"),
  or a quoted text in a formula that reads `trigger.id` (`idAsksIn` in `core/flow/triggerIdAsks.ts`,
  in doubt it counts); an ID a trigger of the automation's own trigger place has is left out.
  **Moving says the same** (0.17.3, Session 140 continued, owner 22.12.): the dialog "Auf Version N
  umstellen" (head, "Benutzt von", check-up card) has the same row and sentence, from the same
  source (`GET …/own/behind`: `movePlanFor` with the version it runs on as `was`), in either
  direction (a newest that is an older state brought back makes the move go back). A hint, not a
  lock: not picked at the start, a click picks it; HA's state plays no part, a flow disabled in HA
  counts. "Wert eintragen …" says it above the tiles too, from the row's hint, next to the lost
  places (`useFillingLoss`), with the page's ending instead of "Ohne Haken …" (there is no tick
  there): „… sie laufen nach dem Umstellen nicht mehr. Der Stand davor bleibt in den Versionen der
  Automation.“ (`lostAsksMove`, like `lostStepsMove`).
- **Things are never fixed, slots neither** (`fixIngredient` refuses). From an automation, every thing
  becomes a required ingredient; `sun.sun` and `zone.home` stay fixed (same in every home; one list, `SHARED_ENTITIES` in `core/entityId.ts`). A thing is the value of `entity_id`,
  `device_id`, `area_id`, `zone` (zone trigger and condition) or `scene` (the short step `- scene:
  scene.x`; `THING_KEYS`, same file; counter-review G6: zone and scene stayed fixed). The same entity at several
  places is one ingredient with several places, also when one place is a target that only names it
  (`target: { entity_id: … }` → `target: { entity_id: !input … }`); a target with areas, devices or
  `all` stays a target of its own.
- **Places by name, not entity ID** (ground for pool #24): a recipe names places by the ingredient
  key; only the automation made from it has IDs.
- **Presets** (ground for pool #23): `openWithArea` takes a room and known values and suggests a thing
  only when exactly one of the room fits; with two or more it lists the candidates and guesses nothing.
- **Switching over is never done by itself** (owner 08.12., "nur A"): only from the B page right
  after saving, only after the confirm dialog, and a different flow only when confirmed on purpose
  (`allowDifferent`; the backend compares again). A missing required value locks the button. The
  values it sends come only by ingredient key from `thingValues` (`adoptValues`): the things as
  the automation had them, an opened fixed value as the automation has it at that place, the steps
  of a place made from them. Never by a path of the recipe: a path moves with every step deleted or
  moved, and read in the automation's flow it gave one lamp the other's entity (review 16.12.,
  finding 1). **The automation's own value, whatever page B did before** (counter-review G14): a
  fixed value changed on page B (45 → 30) and then made an ingredient ("Optional", "Pflicht",
  "Neue Zutat" at a thing that stayed fixed, counter-review G1, or the steps of a place) gets the
  automation's 45; the 30 is the blueprint's alone (default, fixed value). `FreshDraft.origins`
  (path → path in `originFlow`, `originsOf`) starts with every plain value at its own place and
  follows the steps like `missing` (`followPlaces`, also into a place's default and back); values
  never move inside a step, so a step's place in the automation follows from any value of it that
  still carries one (`ownPathsOf`, `keepOwnValue`, `ownStepsAt` in `utils/blueprints/ownValueAt.ts`).
  A copied step ("Doppeln") takes the place of its original, so its ingredients get the original's
  value of the automation even when page B changed the copy (owner 17.12.); switching is free and
  says it runs differently (a step more). A field page B added to a step of the automation (`to`
  became `not_to`, "für 5 Minuten" added) gets page B's value, and the dialog says it runs
  differently (G14 review, H2, owner 17.12.); a value the automation has there always wins. Page
  B's value as it is now: made "Fest" again and changed, it does not keep the value it had as an
  ingredient before (`keepOwnValue` asks the step before the earlier key, H5). A step
  added on page B stood nowhere: its ingredients get no value of the automation, never one left
  from an ingredient that had the key before; required, that locks the button like any missing one. An empty value of the automation is kept as its own, but not sent: the backend
  counts an empty value as none (`cleanValues`), so `adoptValues` leaves it out too and a required
  one locks the button, with its own sentence (`adoptEmpty`: empty in the automation, not missing
  in it; `ownAdoptCheck` answers `isEmpty`, counter-review G1 side point). Both sentences have a
  form for an automation and one for a script, like `adopt` and `adoptTitle` (G14 review, H4); so
  do the save line's `stays` and the toast `adoptFailed` ("„X“ bleibt, wie es ist." for a script).
  Before saving, the save line says it first: its note reads "Nach dem Speichern lässt sich „X“ so
  nicht umstellen: …" with the same sentence the lock will give, else "„X“ bleibt, wie sie ist."
  (`adoptLater`; `ownAdoptCheck` also runs on an unsaved draft; saving stays allowed; G14 review,
  H3). The button, the lock, the note and the dialog live in `composables/blueprints/useOwnAdopt.ts`. Optional, the default
  fills in, and the dialog says when that runs differently. Other
  automations are not switched from a menu; they are made anew from the blueprint. The backend holds
  the same line: `POST /own` keeps the flow it was made from (`fromEntityId` in the history) and
  `adopt` takes only that one (`BLUEPRINT_ADOPT_NOT_ORIGIN`).
- **The text of a formula can be changed** (0.17.2, Fund 72) in the app's formula window
  ([templates.md](templates.md#rules)), also when it reads an ingredient: the bridge stands with the
  ingredient, not in the flow, so the text goes through `markedFlow` / `unmarkedFlow` untouched and the
  file gets the bridge again (`ownBlueprintFormula.spec.ts`). An ingredient whose variable no formula
  reads any more leaves the recipe, with the toast that names it, like with a removed step.
- **A trigger's formula changed by hand finds the ingredient it reads** (0.17.2, Fund 77): HA computes
  it before `variables` exist, knows `trigger_variables` only and says nothing about a name that is
  not there: the automation is on and never starts. `forSaving` moves the bridge there on every save
  and for its dialog (`withTriggerBridges`, `core/blueprints/recipe/triggerBridges.ts`). The server
  does the same since 0.17.3 (Fund 92, `acceptedOwn` in `own/own-finished.ts`, for making, the plan
  and saving a version): a client that skipped `forSaving` got 200 and an automation that never
  started. Twice changes nothing; only a recipe the bridges move goes through the worker once more,
  for the YAML HA gets. An
  automation that gives this ingredient a helper ("{{ states('input_number.x') }}") would then stop:
  HA cannot set up its triggers and only logs it, `validate_config` does not notice. So
  `trigger-variables.ts` in the backend finds it, on every way onto such a version: saving a version
  (`refusalOf`: it stays on its version, with HA's sentence), the dialog "Auf Version N umstellen"
  (`movePlanFor`: the row says why and cannot be picked), and making an automation, changing its
  values, moving and adopting one (`checkValues`: `422 BLUEPRINT_VALUE_FIXED_ONLY` names the
  ingredient). Nothing new is asked of HA for it. An automation with its own `trigger_variables` beside
  `use_blueprint` (written by hand; they replace the blueprint's, probe9) gives the trigger that value,
  so a helper for the ingredient is fine there (0.17.3, Fund 87): `checkValues` takes the stored flow's
  own keys when changing values and moving (`stored`, `ownKeysOf`), `movePlanFor` too, like `refusalOf`.
  The formula window says it before "Übernehmen" when a trigger's formula reads an ingredient
  (0.17.3, Fund 84, [templates.md](templates.md#rules)): until 0.17.2 the ingredient lost its helper
  without a word.
- **No version is saved with a step that is not filled in** (0.17.2, Fund 73): a template without its
  formula, a state trigger without its entity. HA saves such a blueprint without a word and then loads
  no automation on it. One rule for both sides, `core/blueprints/recipe/unfinished.ts` (which fields:
  `stepNeeds.ts`): the flow with
  its branches, options, repeats and waits, and the defaults of places for own steps. Only what every
  HA since 2025.8 refuses counts, never more (measured step by step against `validate_config`, saving
  and loading; the check "Unfinished steps" in `scripts/ha-check/checks-unfinished.mjs` repeats it):
  an action without data, an empty text, `at: null` and an empty `target` are fine, so is a `repeat`
  with `while` or `until` without conditions (null or `[]`; HA stops a `while` after 10 000 rounds,
  0.17.3, Fund 85; a place for own conditions that is a `while` and stays empty says so on its tile,
  "Ohne Bedingung: Home Assistant wiederholt 10.000-mal und bricht den Durchlauf dann ab." (the flow
  editor's sentence `flow.branch.alwaysWhile` with its own lead, owner 22.12., Session 144 Punkt 8), `isEndlessLoopPlace` in
  `utils/blueprints/endlessLoop.ts`, Fund 85 d; an empty `until` runs once and says nothing, like the
  flow editor; `count` and `for_each` as null HA refuses), a kind nobody lists
  says nothing, and a step switched off counts, since HA refuses it as well. Kinds HA describes itself
  are read from its catalog (`catalogNeeds`: required fields without a default, the target). In the
  app `useOwnBlocked` greys "Speichern" out and names the step ("Im Ablauf ist „Template“ noch nicht
  ausgefüllt.", with several how many there are, with the place when it stands in a default), for the
  next version, "Version N zurückholen" and a new own blueprint. Its field is orange
  (`unfinishedFields.spec.ts` keeps that for every kind that can be added); where HA needs any of
  several fields the first one is asked for until one is there, in plain automations as well
  (`askedOneOf`). Unfinished steps cannot become the default of a place either: a default is not shown
  as steps, so nobody could fill it in. The backend refuses the rest with `BLUEPRINT_UNFINISHED`
  (`own/own-finished.ts`, `POST` and `PUT …/own`).
- **Whether saving is allowed never depends on the home's state at that moment** (0.17.3, owner
  21.12.2026, docs/decisions.md): no check that locks saving, switching over, bringing back or
  replacing reads a live state (a switch, a sensor, the time). What only fails in some states is a
  hint. Allowed: what follows from configs and files (HA's `validate_config`, a flow HA could not
  set up, which HA marks `unavailable` because of its config) and HA's answer which names it knows
  (no state). `trigger-names.spec.ts` ("never depends on the home's state now") runs the same
  formulas with a switch off and on and expects the same answer.
- **No version is saved whose trigger formula reads a name HA does not know there** (0.17.3, Fund
  86): HA renders a template or numeric_state trigger's `value_template` before `variables` exist,
  with the trigger variables and `this` only. A name that is none of them (a typo, a variable of
  `variables:`) makes the automation never start; HA only logs it, the formula window showed the
  error but saving went through and the dialog said "Passt". `trigger-names.ts` lists the
  candidates (`variablesIn` minus the flow's `trigger_variables`, every ingredient's variable,
  `this`, `state`, `trigger`, Jinja tests, names the formula defines itself and places that read no
  value: `trigger-name-uses.ts`); HA then says which of them it does not know, with one render of
  `x is defined` per name (`repositories/names-question.ts`, at most ten formulas; it reads no state).
  **Only what fails whatever the home's state blocks** (0.17.3, Fund 101, owner 21.12.2026: up to
  then HA's strict render with today's states decided, so `{{ is_state(x, 'on') and not vacation }}`
  was refused with the switch on and saved with it off). HA renders trigger formulas leniently: an
  unknown name only raises where it is compared, computed with, read into or turned into a number
  (`> < + - * / % .x [0]`, `| float`, `| int`; measured on 2026.12.3, `trigger-name-uses.spec.ts`),
  elsewhere (`not x`, `x == 'on'`, `'a' ~ x`, `x | default(1)`) it counts as empty. `judgeNames`
  blocks such a raising place only in a formula without `and`, `or`, `if` and loops, where every
  part runs every time; every other unknown name is a hint (`nameHints`, `fails` true when the
  place raises). The hint stands above the save line and in the dialog, in the notices' pattern
  (`planNotices` kind `names`): „„vacation“ kennt Home Assistant beim Auslösen nicht, dort zählt es
  als leer.“, or „… Kommt ein Auslöser an diese Stelle, scheitert er dort.“ HA silent blocks
  nothing. `/own/plan` answers `unknownName` and `nameHints`; `useOwnBlocked` greys
  "Speichern" out with "Der Auslöser „Template“ liest „nobody_knows“. Das kennt Home Assistant beim
  Auslösen nicht, so würde die Automation nie starten." and `askSave` opens no dialog for it. The
  backend refuses it with `422 BLUEPRINT_TRIGGER_NAME_UNKNOWN` (`requireFinished`, `POST` and
  `PUT …/own`). A new own blueprint, never saved yet, gets the same before the click (0.17.3, Fund
  86 for a new one): its page (`OwnBlueprintNew`, `useOwnNewNames`) asks `POST …/own/names` a
  moment after the last change (`OwnNamesService`: the worker check and bridges of saving, then
  `nameCheck`), greys "Speichern" out through `useOwnBlocked` and shows the hints above the save
  line (`OwnPlanNotices`, the same component as an own blueprint's notices); a click before the
  answer asks once more first and saves nothing when a name stops it. Other
  trigger kinds bring names of their own (MQTT's `value_json`) and are left alone, and so is a
  trigger HA does not set up (Fund 100: `enabled` false; a formula or `!input` there is decided per
  automation, so it is not asked about either: rather miss a check than hold back what HA runs).
  The demo's fake HA answers the `x is defined` question with the variables given.
- **Home Assistant is asked first** (0.17.2, Fund 74): `blueprint/save` never looks at the steps, so
  HA takes a version it then loads nothing from, and the automations on it stand still without a
  word. Before `PUT …/own` writes anything, `judgeUsers` (`own/own-users.ts`) fills the new version
  with the stored values of every automation on the main file (its own keys on top, as HA does) and
  asks `FlowCheckService` (`validate_config`, eight at a time) whether HA would load it. Refused: `409
  BLUEPRINT_GOES_ALONG_REFUSED` with the automation and HA's reason ("conditions: required key not
  provided at '[0].value_template'"). HA's own rule decides, never one of ours: a forum blueprint with
  unknown kinds is let through when HA takes it. No answer: nothing is saved, `503
  BLUEPRINT_NOT_CHECKED` says so. `unknown_error` counts as refused, since loading falls over the same
  flow (`time_pattern` with an empty field). Lists over 2 MB are not sent (`FLOW_CHECK_MAX_BYTES`; HA
  drops the connection at 4 MB). Not asked: what stands beside the steps; `mode` and `max` HomeAce
  checks itself (next rule).
  When HA refuses a flow made from a blueprint it only says "required key not provided at
  'use_blueprint'"; `explain` turns that into what helps, for "In HA anlegen", changed values, moving
  and switching over: a newer Home Assistant, else the step of the blueprint that is not filled in
  (`422 BLUEPRINT_VERSION_UNFINISHED`), else HA's reason for the filled-in flow. A blueprint from
  outside (not under `homeace/`) cannot be filled in in HomeAce: `BLUEPRINT_FOREIGN_UNFINISHED` says
  to get a finished version where it comes from and replace it (0.17.3, Fund 83). A step in these
  messages comes as kind and section (`params.step`, `params.section`); the browser says the block's
  title, "Wert über oder unter Grenze" instead of `numeric_state` (`withStepTitle` in
  `utils/blueprints/stepParam.ts`, used by `messagesStore.textFor`; a kind only HA's catalog names
  stays as it is).
- **A `mode` or `max` HA does not take is found before saving** (0.17.3, Fund 79): HA's schema takes
  `mode` only as single, restart, queued or parallel (exact case) and `max` only as a whole number
  from 2, whatever the mode (`Coerce(int)`, then at least 2; measured in 2026.12.3: 2.7 counts as 2,
  "3.0", `true` and "{{ 3 }}" are refused). `validate_config` lets a blueprint flow through with it,
  and HA then does not load the automation: after "gespeichert" it stood still when an ingredient gave
  `max` the 1 (7 of 626 forum blueprints pass `mode` or `max` through). `run-settings.ts` checks
  the filled-in flow and `silent-refusals.ts` puts it beside the helper of Fund 77, so the same ways
  find it: saving a version (`refusalOf`; the row stays: "Bleibt auf Version 2: „Läufe“ ergibt als
  Höchstzahl der Durchläufe 1, Home Assistant verlangt eine ganze Zahl ab 2"), the
  dialog "Auf Version N umstellen" (`movePlanFor`), and making an automation, changing its values,
  moving and adopting one (`checkValues`: `422 BLUEPRINT_RUN_MAX_INVALID` /
  `BLUEPRINT_RUN_MODE_INVALID`). The sentence names the ingredient, else the blueprint (the value
  stands in its file or in the automation's own keys). Rows carry `why` (`{ kind, setting, value,
  name }`), so the browser says it in its own words (`useWhyText`, `blueprints.why.*`) instead of
  HA's English; since Fund 83 also for the helper of Fund 77 ("Bleibt auf Version 1: „Grenze“
  braucht hier einen festen Wert, weil ein Auslöser ihn liest; …" instead of "Use of 'states' is not
  supported in limited templates"). After "Wert eintragen …" the head says what the row said
  (`BlueprintFillingNote.vue`, the row's `hints` in `FillingMove`): the missing values, the reason
  in these words, HA's reason, or only to check the values; up to 0.17.2 it always asked for missing
  values.
- **The other keys beside the steps are checked the same way** (0.17.3, Fund 93): HA saved a
  blueprint with `max_exceeded: quiet`, `trace: { stored_traces: -1 }`, `initial_state: maybe`, a
  script `icon: 5` or `fields` that are no mapping of fields, and then the automation or script was
  gone. `beside-settings.ts` checks them after HA's schemas of 2026.12.3 (each value tried in its
  container with the real `PLATFORM_SCHEMA` and `SCRIPT_ENTITY_SCHEMA`), `py-values.ts` holds
  Python's rules they need (`Coerce(int)`, `cv.boolean`, `cv.string`, `strip()` without U+FEFF).
  What HA takes: `max_exceeded` one of silent, critical, fatal, error, warning, warn, info, debug,
  notset in any case but without space; `trace` a mapping with only `stored_traces`, a whole number
  from 0 ("5", 2.7 and true pass); `initial_state` true/false, any number or one of 1, true, yes, on,
  enable, 0, false, no, off, disable; `icon` a text with ":" and no space after stripping (a list is
  left to HA); `fields` a mapping of mappings with only name, description, example (texts), default,
  advanced, required (`cv.boolean`) and a selector that is a mapping of exactly one kind. Which kinds
  of selector there are and what each takes grows with HA's version, so a kind is never refused:
  `{ nope: {} }` is still saved and HA does not set the script up. Since Fund 93 (0.17.3, owner's
  choice) the row says it, the row stays pickable: "„nope“: unbekannte Art (Stand Home Assistant
  2026.12). Home Assistant lehnt sie vielleicht ab." (owner's words 22.12.; until then "… Home
  Assistant 2026.12 kennt diese Art nicht"; `unknownKinds` of `/own/plan` and `/own/behind`,
  `unknownKindsOf` in `own/own-plan.ts`, `TARGET_HINT.unknownKind`). Two places say nothing ahead,
  checked at a throwaway HA 2026.12.3 (Session 146): the first save of such a blueprint without users
  (HA takes the file, `blueprint/list` shows it without an error) and filling it in: HA refuses the
  script there ("Unknown selector type nope found at 'use_blueprint'"), and the app shows
  `400 FLOW_INVALID` with HA's words, nothing is written. The known kinds are a fixed list,
  `HA_SELECTOR_KINDS` in
  `core/blueprints/import/haSelectorKinds.ts` (46, read from `SELECTORS` in HA 2026.12.3's
  container), so the answer never depends on the home's state; HA has no way to ask for them. The
  version in the sentence is the one the list is from (`HA_SELECTOR_KINDS_FROM`), not the running
  HA's. `scripts/ha-check/blueprint-schema.mjs` reads the same list and names new kinds in the HA
  release check. They go the same ways as `mode` and `max`: the row
  stays ("Bleibt auf Version 2: „Start“ ergibt als Zustand beim Start „maybe“, Home Assistant verlangt
  an oder aus (true/false, on/off, yes/no, 1/0)"), and a write gets `422
  BLUEPRINT_RUN_MAX_EXCEEDED_INVALID`, `BLUEPRINT_TRACE_INVALID`, `BLUEPRINT_INITIAL_STATE_INVALID`,
  `BLUEPRINT_ICON_INVALID` or `BLUEPRINT_FIELDS_INVALID`. `why.value` has the place below the key
  in front ("stored_traces: -1", "a.selector: {}"), and the sentence names the ingredient whose
  `!input` stands at the key or above that place, else the blueprint. A browser that does not know a
  key shows HA's reason (`useWhyText` answers null). Not checked: `alias` and `description` (HA
  refuses null, a list or a mapping there too; not asked for in Fund 93).
- **Bringing an old config back gets the same lock** (0.17.3, Fund 80): "Version zurückholen" and
  "Kürzlich gelöscht" write an old config back as it was. Its helper value was fine on the blueprint
  back then; if a trigger reads that ingredient by now, the automation would be on and never start.
  `VersionsService` asks `VersionRestoreGuard` (`versions/restore-guard.ts`) before it writes; the
  blueprints module registers its rule there (`restore-check.service.ts`, the other way round would be a
  module circle: editor → versions). The rule is `silentRefusalOf` with the config's own keys, so the
  answer of "Version zurückholen" is the one of changing values: `422 BLUEPRINT_VALUE_FIXED_ONLY` or
  `BLUEPRINT_RUN_*_INVALID`, nothing written. "Kürzlich gelöscht" brings one with a helper back anyway
  and says why (`still`, owner 21.12.2026; a run setting stays in the trash, HA refuses to save it
  itself; see [versions.md](versions.md)). Without the blueprint, or one HomeAce cannot read,
  HA decides, as before. One already on such a config (restored before 0.17.3, or the blueprint
  changed in HA) is named by the check-up: `STAND_STILL_REASON.fixedOnly` (`stand-still.service.ts`
  looks at automations whose filled-in `trigger_variables` in the snapshot use a function HA does not
  compute there, `hasEarlyHelper`, and reads only those further), with "Wert eintragen".
- **A broken version blocks nothing** (0.17.2, Fund 74): up to 0.17.1 a version with an empty template
  could be saved; its automations stood still, HA refused to move them onto a frozen copy of it, and
  so every later save failed, also the one that repaired it. Now an automation HA does not load on
  the version so far (`stuck`) always goes along: picked and fixed in the dialog, "Keine" keeps it,
  with the reason ("Steht still, weil Version 7 unfertig ist. Geht deshalb mit."). It goes along even
  when it lacks a required value of the new version or HA refuses that as well: it cannot get worse,
  the row says that it stands still afterwards too, and the check-up then asks for the value. Sent as
  staying anyway: `409 BLUEPRINT_CANNOT_STAY`.
- **Those that stay are moved all or none** (`switchStaying`, `own/own-switch.ts`): when HA refuses one,
  those moved already go back onto the main file, a copy written for this save is deleted again (HA
  lets go of it a moment later, so a few tries) and `409 BLUEPRINT_SWITCH_REFUSED` names the automation.
  The same when HA then refuses the main file. When HA does not answer in between, nobody knows what
  was written: those on the copy run the same version from there, and the next save goes on from that.
- **HA 2025.8 does not count a flow it could not load as a user** of its blueprint (`search/related`,
  `blueprint/delete`); 2026 does. `usersOn` (`own-blueprints.service.ts`) and the list add those
  standing still, so the dialog, "Benutzt von" and deleting are right on both.
- **HA never counts a flow disabled in HA** (registry `disabled_by`; HA does not set it up, so
  `search/related` and `blueprint/delete` leave it out; 0.17.3, Fund 85 b). `disabled-flows.ts` takes them
  from the stored configs the home snapshot already read (`snapshot.disabledStored`; only the registry
  decides, on or off plays no part; one way for both readers, see dependencies.md),
  `BlueprintStandStillService.disabled()`,
  `uncounted()` = standing still + disabled for `usersOn` and the list (never the check-up). So the save
  dialog lists it ("deaktiviert" after the folder, `userStateKey` in `utils/blueprints/ownUsers.ts`, the
  word of the entry head's badge), it may stay or go along like any other, deleting a file it runs on is
  refused, and "Datei entfernen" is not offered for its copy. A disabled flow on a missing file gets no
  row of its own. `GET /api/blueprints/users` stays HA's answer **without** them (owner 22.12., Session 144
  Punkt 6 b: kept so); never take it for a place the user sees, take `usersOn` / the list's `users`. The fake
  HA leaves them out like HA.
  HA's `automation/config` / `script/config` do not find a disabled flow either (seen on 2026.12.3: the
  plan answered `FLOW_GONE`); `EditorService.requireStoredFlow` (and with it `getBlueprintUse`, moving,
  values, renaming, deleting) then reads it from its file by the registry's unique ID
  (`editor/disabled-stored.ts`). `getFlow` (the editor) reads it there too since Fund 109, filled in by HA's
  `blueprint/substitute` (`shownOfDisabled`). The fake HA answers like HA
  since 0.17.3 (Session 149, `demo/fake-ha/set-up.ts`): no config and no state for a disabled flow, and an
  enabled one stays "unavailable" until a reload. So the demo, the unit tests on the fake HA and click case
  157 against the demo show such errors too; the lab check
  (`gegenpruefung-0.17.2/s144-fund85b-deaktiviert.mjs`) stays the proof at the real HA.
- **Formulas and bridged values stay open** (`fixPlace` → `formulaNotReplaced`): a template reads
  them by name, fixing would leave the template reading nothing. Things and slots stay open too
  (`fixLockOf`); the switch names why.
- **Fest back to an ingredient needs one value** (review 16.12., finding 15): a fixed value that was
  an ingredient opens again at all its places (`reopenPaths`, `utils/blueprints/reopenPlace.ts`).
  When one of them was changed meanwhile, the places differ and `openPlace` would answer
  `differentValues`; the context menu, the drop places and the window grey "Optional" and "Pflicht"
  before the click with `blueprints.own.lockDifferent` (`hasDifferentValues`).
- **A target is only whole for a target ingredient** (`unmarkedFlow(config, targetKeysOf(recipe))`):
  on the way back from the flow editor, `{ entity_id: marker }` becomes `target: !input …` only when
  the ingredient's selector is `target`; for an entity it stays `target: { entity_id: !input … }`, since
  HA takes no target that is a plain text. A place that stood the other way round (`target: !input lamp`
  with an entity, an entity of a target that is a target ingredient) carries it in its marker
  (`homeace_input_whole.`, `homeace_input_entity.`), so it goes back word for word.
- **`target` is a target only next to `action`, `trigger` or `condition`** (`targetSpots.ts`, Fund 162,
  0.18): under `data`, `variables`, `event_data` and the like it is a field like any other (a phone, a
  room) and goes through as it is. Before, every change of such a blueprint saved `data: { target:
  { entity_id: !input … } }`, and the message no longer arrived.
- **An edited flow keeps only used ingredients** (`dropUnused`): one that loses its last place goes,
  and the toast names it; a variable a template reads counts as used.
- **A place for own steps is a step of its own** (0.17-Fund 15): written as a list item
  `- sequence: !input <key>` (HA's own fields only, an empty `[]` runs nothing), never as a list in a
  list. A whole list as a place (`then: !input <key>`) stays as it is; once a step is added next to
  it, both become steps of their own. `markedFlow` keeps the form in `homeace_slot_form`, so the way
  back writes exactly what came in. `checkAdopt` unpacks a `sequence` that holds only steps (not in
  `parallel`, not with `variables` or `response_variable` inside), so a place filled with the steps
  it replaced counts as the same flow. Places for own conditions: 0.17.1.
- **A place has no entity for HA's state words**: the marker `homeace_input.wet` has no domain, so
  "zu on" showed where the automation said "zu Nass" (review finding R36-5). `recipeDisplayFlow`
  turns a marker in `stateText`/`attributeText` into the entity filled in (`ingredientValue`, from
  `RecipeView`'s values, else the ingredient's default), else into the places its selector allows
  (`placesOfIngredient`: `binary_sensor.moisture`, then `binary_sensor`; `StateSource.places`).
  Holds on the blueprint page, in "Blueprint daraus machen", in filling in and in the flow tab of a
  switched automation.
- **The value windows look at the same place as the texts** (0.17.0, Fund 43): only the texts were
  resolved, so the window of "Zustand ist" at an ingredient got the marker, offered nothing and kept a
  typed "Erkannt" as text. HA compares with `on`, so the condition was never met, and the chip read
  "Erkannt" either way. `withResolvedEditors` (`utils/blueprints/ingredientWords.ts`) resolves every
  `ChipEdit` of the flow: chips, the quiet line, "+ Option", "ist" / "ist nicht", nested blocks,
  attribute names. A new kind of `ValueEditor` that names entities belongs in there.
  `StateSource.isOpen` marks an ingredient whose states nobody can list: any kind of thing
  (`entity: {}`), or selections that each have their own, with a default too (it is only an example).
- **A tile dragged over the flow is refused with the reason** (0.17.0, Fund 43; before, nothing
  happened and nothing said so): `flowRefusalOf` in `useFlowEntityDrop.ts`. Not in `ONLY_ELSEWHERE`,
  since the groups of the card take that kind.
- **A tile dragged over the navigation is refused with the reason too** (0.17.3; before, nothing
  happened and nothing said so): a folder, "Ohne Kategorie", an area and "Ohne Bereich" step back
  from the start of the drag (`data-drop="no"`, like for a device row of the fill list) and the
  card at the pointer says in grey "Eine Kachel geht nur in eine Gruppe ihrer Blueprint"
  (`drag.why.tileOnlyGroup`). One place: `answer` in `composables/dragDrop/useEntryDropTarget.ts`,
  which all four use; it answers before the wait for a running move, and `drop` calls nothing for
  that kind. Again not in `ONLY_ELSEWHERE`: `useRecipePlaces` asks `refusalKeyOf` before its own
  rule and would refuse a tile in the groups of its own card (guard in `useRecipePlaces.spec.ts`).
  A dragged folder stays `none` there (it is sorted elsewhere). Scene and group (`useSignZone`)
  stay as they are: none is open beside an own blueprint. Tests: `useEntryDropTarget.spec.ts`;
  click case 175.
- **A duration has the fields of the flow (0.17.3, Fund 76; owner 21.12.: „damit der user gar nicht erst rätseln
  muss“):** a tile with a duration (`FIELD_KIND.duration`), while filling in, in the values of a finished entry and as
  the default in an own blueprint's window, shows it in words like its chip in the flow ("5 min", "1 h 30 min",
  "30 min vorher") as a `FlowBlockChip`; a click opens the flow's chip editor at the chip (`ChipEditorPopover`, one
  field per part, days, milliseconds and before / after where the selector has them: `durationKind`). No "h:mm:ss"
  to type any more: until then typing read two parts as minutes:seconds and showing read them as HA does
  (hours:minutes), so "00:05" typed was five seconds and showed as five minutes once stored. Which way a value takes
  is the flow's own choice (`editorForSelector` in `useFillDuration`), so the tile and the flow take the same values:
  "00:05" (HA: hours and minutes), "0:05:00", seconds as a number or text, `{minutes: "5"}`, a sign where the selector
  allows one, fractions down to a millisecond. **Looking never changes a value**: "Übernehmen" without a change sends
  nothing (`inputState`), and a change keeps the form the value had (`joinDuration`: "00:05" becomes "00:06:00",
  300 becomes 360, an object stays an object; a new one is written as HA's editor does, `{hours, minutes, seconds}`).
  The fields keep what is typed (90 minutes stay 90 in the window); a value written as text is written whole
  ("01:30:00"), and the next opening shows 1 h 30 min, as the flow does. A formula, a text HA does not read ("5 min")
  and a value finer than a millisecond keep the text field the tile has for formulas (code font); while it is typed
  in, it stays that field, even once the text reads as a duration, so nothing turns into a chip under the cursor
  (`isTyping`). An object the fields cannot hold (a formula in a part) is only shown in words. "5 min" stored that
  way still shows `notADuration` under the value ("keine Dauer, die Home Assistant liest, zum Beispiel 0:05:00") and
  only warns, like a number out of range: a blueprint may use the input only in a formula, which takes "5 min", and
  where it is a duration HA refuses it when saving. `durationSeconds` in `core/blueprints/form/durationValue.ts`
  reads what `cv.time_period` reads (HA 2026.12.3, asked in the container); the fields read every such form to the
  same length (`FillDuration.spec.ts`). The "Home Assistant nimmt es trotzdem an" footer leaves such values out
  (`FormModel.wrong`). Checks live in `valueChecks.ts`, re-exported by `formModel.ts`. Tests:
  `durationValue.spec.ts`, `FillDuration.spec.ts`, `RecipeViewWindowWords.spec.ts`, `useValueTiles.spec.ts`; click
  case 144.
- **A text over several lines and a formula open the flow's window too (0.18, Fund 179):** a text with
  `multiline: true`, any text whose value or default has a line break (`hasLineBreak`), and every input with the
  selector `template`. A one-line field drops the line breaks as soon as something is typed, so the tile shows one
  cut line of the value in a button (`FillValueButton`, the whole text on hover) and keeps its size; the click opens
  `ChipEditorPopover` with several lines (Enter is a line break, "Übernehmen" takes it, Escape drops it) or with the
  formula editor. "Entfernen" in it takes the value away, except for a needed one. "Je nachdem": a row whose text has a
  line break gets a field of two lines (`ConditionalValueInput`); a new row stays a field of one line. Tests:
  `FillLongText.spec.ts`, `ConditionalValueInput.spec.ts`; click case 204.

## Inputs shown only when (`visible`, HA 2026.11)

0.17.0 test finding 2: a widely used community cover blueprint (176 KB, 86 inputs, 49 with
`visible`) was refused 49 times as `unknownKey`. HA knows `visible` since 2026.11 (HA commit
`bd1a16a51`, `helpers/field_visibility.py`, `components/blueprint/schemas.py` and `models.py`).

**HA's rules** (read from HA 2026.12.1's own code, rebuilt in `core/blueprints/import/visibility.ts`):

- `visible` on an input and on a whole section: `true`, `false`, one condition or a list (all
  must hold; an empty list holds). A section's conditions hold for each of its inputs on top of
  their own (`_combine_visible`).
- A condition is exactly one of `{ field, operator?: eq | not_eq, value: scalar }` (no operator:
  `eq`), `{ field, operator: in | not_in, value: [scalar, …] }`, `{ field, operator: exists |
  not_exists }`. `field` names an input anywhere in the blueprint (sections are flat).
- HA compares against the stored values with the defaults filled in, with Python's `==` (`true ==
  1`, a text only equals a text). `exists` means neither nothing nor `""` (`0`, `false`, `[]`
  exist). A hidden input reads as absent to the other conditions; hiding repeats until nothing
  changes (`get_hidden_fields`). HA's own form compares with `===` and goes once in dependency
  order; HomeAce follows the server, which decides what runs.
- **A hidden input runs with its default** (none: nothing), whatever value is stored, and a hidden
  required input is never missing (`inputs_with_default`). HA's form hides the row (a section only
  when all its inputs are hidden) and keeps the stored value in `use_blueprint.input`.

**In HomeAce:**

- **Gate:** `visible` is in the allow-lists of inputs and sections and checked strictly
  (`readVisible`): only the forms above, at most `MAX_VISIBLE_CONDITIONS` (20) conditions and
  `MAX_VISIBLE_VALUES` (100) values in a list, `field` a text of at most 100 characters, compared
  texts at most 500. Anything else is `badVisible` with the exact path and a `reason`
  (`VISIBLE_PROBLEM`); other unknown keys stay `unknownKey`.
- **Carried through:** `BlueprintInput`, `BlueprintSection` and `Ingredient` keep `visible` as
  written; `blueprintTree` writes it again (own blueprints, versions, frozen copies and copies all
  go through it). Round trip test: `visibility.spec.ts`.
- **Filling in:** `substitute` (dry run, `fillRecipe`, the demo's fake HA) hides like HA.
  `buildForm` marks hidden inputs `FIELD_STATE.hidden`, leaves them out of need, plug and settings
  and never counts them as missing (`isVisibleApplied`, off where the whole recipe is shown). The
  backend checks values with the same form, so a hidden required input does not block creating.
- **Installed blueprints:** reading one through markers alone loses the places of hidden inputs
  (HA puts the default there). `markerRounds` asks `blueprint/substitute` again with values that
  show them (`eq`/`in`: the named value, `not_exists`: nothing, markers elsewhere), and
  `mergeRounds` takes those places back; at most `MAX_MARKER_ROUNDS` (8) calls. The community
  file needs 4 and has no gap. Gaps left: `visible: false`, conditions that never hold, an input
  whose own value decides whether it shows (its place would hold a value, not a marker).
- **Versions:** a required input HA hides is not missing in `planFor` (core `hiddenIngredients`),
  so it never keeps an automation on its version.
- **UI:** while filling in (A3) and changing values (A4) a tile disappears and comes back live as
  the inputs it depends on change (`RecipeView` applies the form's `hidden` only when it has
  values); a section with nothing left shown goes with it, as in HA. Its value stays in the draft
  and is saved like HA's form keeps it; HA runs the default. A marked tile that hides is no longer
  marked. The first open tile and "Noch offen" skip hidden inputs. Looking at a blueprint (A2),
  the import preview and editing an own one (E) show every ingredient; the tile's window says
  "Nur sichtbar, wenn „Morgens öffnen“ an ist." with the inputs' names ("Nie sichtbar …" for
  `false`). There is no editor for `visible`; it stays as the file has it.
- **Refused text:** an unknown key is named with the first input it sits at ("Diese Blueprint
  nutzt etwas, das HomeAce noch nicht kennt: „xyz“ bei „morning_time“.") and the number of other
  places; a `visible` HA would not read says so for its input. Names are plain text, at most 60
  characters. Before 0.17.0 the page asked whether the YAML was broken.
- **Ownership limits:** an ingredient another one depends on can still be fixed or dropped in an
  own blueprint (E); the dependent one then reads it as absent, which HA does too. No warning yet.
- **HA check:** `checkVisibleThroughApp` (`scripts/ha-check/checks-blueprints.mjs`): the app takes
  such a file, HA lists it, the app reads it back with the hidden place, a hidden required input
  does not block creating, HA ignores its stored value and uses it once shown. Before HA 2026.11 it
  expects HA's refusal on save. `scripts/ha-check/blueprint-schema.mjs` compares HA's schema with
  the gate in every HA release check.

## Device fields: what the backend delivers (package 0, 2026-12-07)

Thing filters in 621 community blueprints: 1837 entity inputs (144 filter by integration, 41 by device
class, 2 by supported features, 66 none), 56 device inputs (50 by integration, 14 by manufacturer, 13
by model, 1 by model ID), 119 targets, 10 areas.

| Fact | Today | Needed for |
| --- | --- | --- |
| entity: ID, domain, device class, device, area | `/api/entities` (`EntityOption`) | all entity filters |
| entity: integration (registry `platform`) | `EntityOption.integration` | `integration` filter (144 + 8) |
| entity: supported features | missing | not checked (2 inputs), shown only |
| device: ID, name, area, manufacturer, model | `GET /api/devices` (`DeviceOption`) | device fields |
| device: model ID | `HaDevice.model_id`, `DeviceOption.modelId` | `model_id` filter (1) |
| device: integrations | `DeviceOption.integrations` | `integration` filter (50); from its entities' `platform` and their config entries' domain, not from the device's `config_entries` (removed in HA 2027.8, see [ha-compatibility.md](../ha-compatibility.md)) |

The backend builds `EntityFacts` / `DeviceFacts` (`selectors.ts`) from them in `home-facts.ts` and checks
values with them; the frontend gets the same facts from `/api/entities` and `/api/devices`. A group
also carries the device classes of its members (`memberClasses`, 0.17.3; see "Groups fit by their
members" above).

## Coverage

An input is covered when its selector has its own field (not the YAML fallback). On 621 community
blueprints the gate takes (of 626; refused: 2 with a `script:` key in an automation, 2 with an
undefined input, 1 without `blueprint:`): **8643 of 8682 inputs (99.6 %)**, **593 of 621 blueprints
(95.5 %)** fully covered. Without a field: `object` 26, `config_entry` 6, `media` 3, `choose` 2,
`conversation_agent` 2. Round trips on the same files: recipe → blueprint 621/621, written YAML reads
back 621/621. Demo automations and scripts: 32 of 32 come back the same after config → recipe → filled
in (one with a formula comes back reading a variable).

## Pitfalls

- **"Passt eigentlich nicht" stays mounted without rows** (0.18, click case 165 red after the tile
  fix). `FillOthersRows.vue` holds whether the user opened it; the parent gives it a key per
  ingredient and no `v-if`, and it renders nothing while it has no rows. With a `v-if` on its rows a
  group whose members change live (only fitting ones for a moment, then none) unmounted it and came
  back folded: the empty group seemed gone from the list. Test: `BlueprintFillListSelf.spec.ts`
  ("opened stays open while a group's members change").
- **A tile that changes group is a new element** (0.17.0, Fund 35, owner on preview.3: „der anker
  verschwindet, weil optional ins zugeklappte verschwindet und das popup klebt sich an die seite oben
  links“). Pflicht, Optional and Fest stand in different groups of the card, each its own `v-for`, so
  a mode change draws the tile anew there and the old element leaves the page. A window kept at the
  old one measured a box of 0,0 and sat in the top left corner. So a mode change with the tile's window
  open (switch in the window, context menu, dragging the tile) goes through `openWindowAt` again: the
  folded target group opens ("Kannst du anschließen" with more than six, a folded section, "Fest
  eingestellt"), the page brings the tile into view and the window hangs at it, also to "Fest" with a
  value (before, the window closed there) and back. The window of another tile stays at its own tile.
  `useAnchoredPlacement` keeps a window whose element has no box where it was. A tile changed
  without its window (context menu, dragging) shows where it went the same way (`showTileAt`, owner
  „ja“): its folded group opens, and the page only moves when the tile stands out of view
  (`scrollToPlace` with `isOnlyWhenHidden`), so filling in one tile after another does not jump.
- **A device block acts on its entity, not on its device** (0.17, "Geräte-Falle", checked in HA
  2026.12.2): newer device blocks name the entity by registry ID (32 hex) under `entity_id`. A
  blueprint whose `device_id` is an ingredient but whose registry ID stays fixed switches the old
  entity, whatever device the automation chose, and HA reports nothing. So `thingsIn` leaves the
  device of such a block fixed (`isPinnedDeviceBlock` in `core/blueprints/recipe/recipe.ts`) and the block
  says "Bleibt fest auf …" (`DisplayBlock.pinnedDevice`, only while making or editing). Own
  blueprints saved before this fix can still hold the trap (device as ingredient, registry ID fixed);
  they are not changed without a word. Swapping such a block for an entity block is a later topic.
  The same holds for a plain entity ID (Demo-Fund 1, lab 13.12. on HA 2026.12.2 with `device_id` of
  another device: the trigger fires on the entity only, the condition checks the entity only, the
  action switches the entity only; HA takes it without an error or log line). A device ingredient
  next to it would change nothing, so the device stays fixed and only the entity is the ingredient
  (`isDeviceBesideEntityBlock`, also once the entity is an `!input`, so a made recipe finds no new
  thing). Older own blueprints with both as ingredients stay as they are.
- **HA's words of device blocks load where a flow is shown** (0.17 Demo-Fund 3): `editorStore.deviceWords`
  is filled only by `loadDeviceWords`. Every view that shows device blocks asks for its integrations:
  `useDisplayFlow`, `useVersionLines`, and `useFlowDisplayOptions({ domainsOf })` for `useRecipeFlow`
  (blueprint page, filling in, import, values, share) and `SlotLane` (own steps in a place). A recipe
  reads its domains from `markedFlow`, since an ingredient device is `!input` and `deviceDomainsIn`
  wants text. Without it a blueprint opened directly showed `turned_on`, `is_off`, `brightness_pct`.
- **Markers sit in texts too, not only in chips** (0.17 demo finding 5): HA's words for a device block
  name the entity in the block's title, so a marker `homeace_input.<key>` lands in the sentence.
  `recipeDisplayFlow` puts names into titles and branch labels (`sentence`: `placeText` first, the
  filled value; else the ingredient's name) and shows the technical details in the `!input` form.
  Device blocks may hold a registry ID (32 hex) under `entity_id`; it stays fixed in the blueprint
  and is read through `lookups.deviceContext` (`EntityOption.registryId`), else HA's words say
  "<unbekannte Entität>". The version compare does the same (`namedFlow`, `placeNamesOf`).
- **A frozen copy is a blueprint file of its own** in HA's list. The list column folds it into its
  blueprint (`foldCopies`), but `byUser` must stay per file (`allRows`): the head and the values
  page read the version an automation runs on from the copy's row (`version.mainPath` leads to the
  blueprint).
- **The snapshot's flow configs have no `use_blueprint`:** HA hands a blueprint flow out filled in.
  Which file a flow runs on comes from HA's users of that file (`BlueprintsService.users`, as in
  `olderVersionsOf`) or from the stored config (`loadStoredConfig`, as in the stand-still check).
  A unit test with a raw config in the snapshot passes anyway; probe 41 caught it.
- **A store hands back a reactive proxy:** `move.value.target !== target` is always true after
  `move.value = { target, … }`. Late answers are matched by an opening counter (`openMove`), never
  by comparing objects; the dialog stayed at "Wird geprüft …" until probe 41 caught it.
- **The check-up card "Ältere Version" is quiet** (`QUIET_CHECKUP_KINDS`): it is listed, but counts
  neither in the navigation number nor shows a banner; running on an older version is allowed.
- **Drop the form after the page reacted:** `BlueprintFill` emits `created` and only then drops the
  form; dropped first, the component is gone and its event is lost (the new entry did not open).
- **Fetching is the browser's job:** many hosts do not allow it (CORS); the page then says to download
  the file and drop it, or to copy the text. Do not add a backend proxy for it, and do not hand links
  to HA's `blueprint/import`: the add-on (or HA) would fetch any address from inside the home network
  (owner, 01.12. and again 10.12.).
- **An "Import Blueprint" link is a web page:** my.home-assistant.io answers with a page, not the
  file, and blocks the browser (0.17.0 test finding 1). Never fetch it; take `blueprint_url` out
  (`unpackImportLink`) and check that link like a pasted one.
- **The list column belongs to the ingredient:** while filling in always; in a finished entry only
  while a thing, a choice or a value that takes a helper is marked (`blueprintFill.isListShown`),
  with "Zurück zur Liste". The heading says what the list holds: "Zutaten", the folder or area for things
  and helpers, "Auswahl" over the options of a selection (the line below: "Von der Blueprint
  vorgegeben, eine / mehrere möglich", and that values of your own have no field yet when
  `custom_value` is set), "Wert" over anything else without a folder (0.18, Fund 204).
  **The navigation** narrows only lists of things and helpers. While the list shows and there are no
  counts (`fitCounts` in `useNavNarrowing`), the whole navigation is dimmed and locked (`NavLock`): a click,
  Enter or Space does nothing and says "Klick zuerst eine Zutat an." or "Für „…“ gibt es hier
  nichts einzugrenzen."; no context menu, no drop onto a folder. While filling in with nothing marked it is headed "Zutaten" and lists the
  blueprint's ingredients in the card's groups and order (`FillIngredientList`): ○ "fehlt noch" for a
  required one without a value, ✓ and the value for a set one, "kannst du so lassen" for an optional
  one on its default, the warning text for a value that does not fit. A click marks it like a click on
  its tile (0.17-Fund 41; before, the heading named the navigation's area and nothing stood below)
  and brings the tile into view when it is hidden (`scrollToPlace` with `isOnlyWhenHidden`, like
  `useTileWindow`); a value typed in the tile (`isTypedIngredient`) also gets the cursor, not on a
  touch screen (`pointer: coarse`), a thing or a choice only scrolls. "fehlt noch" is grey like the
  tile and turns to the warning colour only after the first "In HA anlegen" with it empty
  (`stores/fillOutlineStore.ts`, set by `useFillRequired`). A value HomeAce suggested says the tile's
  sentence ("Vorschlag: …") in the second line. With no input to show the line "Diese Blueprint hat
  nichts zum Ausfüllen." or, when all are hidden by `visible`, "Gerade ist nichts zum Ausfüllen
  sichtbar." stands there and on the card (`CardNothingToFill.vue`). Rows and group heads of this
  column share one look in `styles/pickRows.css`.
- **A helper goes in only where every place takes it:** `ingredientModes` asks `valueModesAt` for
  each place of the ingredient (and its bridges: a variable takes a formula, a trigger variable not).
  All take a helper's ID (numeric_state `above`/`below`, a time trigger's `at`) → the ID; all take a
  formula → `{{ states('…') | float }}`, `{{ is_state('…', 'on') }}` or `{{ states('…') }}`;
  mixed → only a fixed value, and the list says so. Only plain entity IDs are written into a formula.
  **Text** (0.18, Fund 202): where a formula goes in, a text field takes text and number helpers,
  selections, counters, dates and sensors (`TEXT_FORMULA_DOMAINS`; text helpers listed first); where
  an entity ID goes in, text helpers only (`domainsOf`). A formula written by hand in this form shows
  as its helper or sensor and is saved as it is.
  The number has no default since 0.18, as "In Formel einfügen" writes it; `| float(0)` from before is
  still shown as its helper and saved as it is (`helperIdOf`). While the helper is out, an action's step
  ends the run instead of sending 0; behind a variable bridge the automation does not start at all then
  (measured on 2025.8.0 and 2026.12.3), and the hint above the helpers says so for a number an action
  sends (`endsRunWithoutHelper`, `FillHelperHint`): "Fällt er aus, bricht der Durchlauf ab.";
  not where the helper stands as an ID or only a trigger or condition reads it. A text an action sends
  carries the word "unavailable" then, and the hint says that too (`sendsWordWithoutHelper`, by the rule
  of the formula window, `outageOf`). "Je nachdem" keeps
  `float(0)` in its conditions.
  All of these ran on HA 2026.12.1 (probe16): delay, action data, numeric_state `below`, time `at`,
  the variable bridge, text, and a text helper ID in a state condition's `state`.
  On/off is never an ID in place of the value. Durations get no helper until a probe shows the unit
  HA reads from a number (seconds?).
- **"Formel …" (0.18, Fund 161, dummy version 100):** the row right under "Je nachdem …" for a number,
  on/off, time, text or duration whose places all take a formula (`canBeFormula`); no row while
  searching, none for things and choices. A duration a formula of the blueprint reads gets none: it may
  ask for its parts (`pause.minutes`), which a text does not have. Where HA takes none, the sentence
  "Hier nimmt Home Assistant keine Formel." stands in place of the row (`isFormulaRefused`), also under
  "Hier geht nur ein fester Wert"; not where HA would take one and only HomeAce offers none (that
  duration, the parts of a `for`). In a finished entry the list column stays closed for a value that takes
  only a fixed one, so nobody reads it there. The row is ticked while the value is a formula. The window
  is the flow's formula window without its switch, because the tile holds the fixed value; it starts
  empty, with the formula that is there (also the one behind a helper or "Je nachdem", so what it
  replaces is seen), or with the one the blueprint has as its default. That one also stands in the tile,
  quiet and without "×". "Übernehmen"
  without a change or with an empty formula keeps the value; a plain number or `true` / `false` typed
  there becomes that value for a number or on/off. The tile shows a button with the formula in one line
  (the whole one in `title`) in place of the field, and "×" leads back to the fixed value. In a text
  field the button comes when the cursor leaves it. A formula from HA stays as it is written, byte by
  byte; a helper and "Je nachdem" keep their own look (`formulaOf` asks them first). What a field would
  hide is shown too: a formula at a place that takes none, or "abc" for a number, as text with "×"
  (before 0.18 the field was just empty). "7:00" is a time like "07:00": the browser's field gets the
  zero, the value stays as it is written (`clockTimeOf`). "×" at a text with a formula reads "Formel
  entfernen", because the whole text goes. Under the formula stand the lines about an outage, by what HA
  does at the ingredient's places (`formulaUseOf`, measured on 2025.8.0 and 2026.12.3): a field of an
  action refuses the word "unavailable" for yes/no, a time, a duration or a number, which ends the run;
  a script, the data of a notification and `variables` of a step get the word. An event is sent without
  its data then, so there is no line. An ingredient the blueprint reads through its `variables` is worked
  out before the first step: a formula that fails keeps the run from starting, `float(5)` counts with 5,
  `is_state` is no; what comes of a word or None in the variable the blueprint decides, so no line says
  it. With a name in the formula only a run knows (`runNames`: variables, `fields`, `trigger`, a
  `response_variable`) "Ergebnis jetzt" says so instead of HA's error.
- **Where HA never works a formula out** (measured on 2025.8.0 and 2026.12.3, 30.12.): the `fields`, name
  and description of a script, an event's name, the text of a `stop`, a step's `alias` and a
  `response_variable` are kept as text, braces included; `required` of a field and a script's `icon` refuse
  it. A condition used as a step (`- condition: numeric_state`, also inside the short `or:` / `and:` /
  `not:`) is a condition like any other: a limit takes a helper's ID, a state formula is saved and never
  true, `for` takes one. A `for_each` list and `set_conversation_response` do work it out. `valueModesAt`
  follows this; in 628 collected blueprints 315 ingredients of 80 lost the way to a formula with
  that: 314 in the `fields` of a script (269 of them its `description`), one event name. What is stored
  at such a place (a formula, a helper, "Je nachdem") is shown and saved as it is.
- **"Je nachdem" (D1, dummy version 74):** offered only where a helper goes in as a formula
  (`canBeConditional` = `helperUseOf(...).as === "formula"`, number, on/off, time, text; not durations
  until their probe), as the first row of the list column (gone while searching) and as the tile's
  chip "Je nachdem (N Fälle)" (click opens, "×" a fixed value again). Five kinds of sentence, never
  typed (owner 01.12.): someone home or not (`zone.home` counts people: `> 0` / `< 1`), sun down or up
  (`sun.sun`), something on or off (input_boolean, binary_sensor, switch, light, fan), a number above or
  below (sensor, input_number, number), a time span (HA's rule: `after` counts, `before` not, over
  midnight when `after` is later). Row values are fixed values of the field's kind; "Sonst" starts
  with the value as it was. The value is one formula (`simpleFormula`); a finished value opens as rows
  again only when `readSimpleConditional` writes back exactly the same text, so a formula changed by
  hand stays "Formel". The row menu "⋮" (also a right click) is the step menu of the flow editor
  (`ChipEditorPopover` with `isOverDialog`, above the dialog's scrim); Escape with it open closes only
  the menu. "Ausprobieren" starts from the home as it is now (states, clock) and runs the rows through
  the dry run; nothing in HA is switched. Click case: internals `Werkzeuge/flow-probe/38-je-nachdem.mjs`;
  the time span and `zone.home` parts on a real HA (2026.12.1, also as a blueprint value):
  `Werkzeuge/blueprint-probe/probe17.mjs`.
- **"Alle | Geändert" shows the entry, not the blueprint:** only in a finished entry of a large
  blueprint (more than 12 ingredients), two named buttons in the look of the list's tabs (0.17-Fund 42,
  before: one button "Nur meine"). It starts on "Geändert" only when something is changed, else on
  "Alle". Changed = stored in the entry (even when equal to the default), changed in the draft, missing
  or wrong; both counts are about the optional things and settings. No group disappears: with nothing
  changed in "Kannst du anschließen" or "Einstellungen" the head stays and a line says "Nichts
  geändert, hier gilt die Vorgabe." with the link "Alle zeigen". A tile that was marked stays until
  another entry opens, so a value set back to its default does not vanish under the cursor. The
  search always looks through everything: at the first letter the switch jumps to "Alle" (so the card
  never shows more than the button says, "Kannst du anschließen" included) and stays there when the
  search is cleared; the other way round, choosing "Geändert" clears the search (counter-review G1).
  A tile marked by a click in the ingredient list stays under a search, and its section is
  remembered as open for after the search (G2, `isSectionOpenOwn` in `useCardFolds`); the group "Kannst du anschließen" that "Geändert" held open stays open
  (`useCardFolds`). The tooltip of "Geändert" says what it counts: what the entry itself sets, also when
  equal to the default, plus what is changed in the draft and what does not fit. The demo
  has `automation.office_climate` on `demo/room_climate.yaml` (14 ingredients in sections) for it.
- **"Gleich einschalten" off is a second step:** HA makes every new automation switched on;
  the backend switches it off in the same request (`isOn: false`, `entries` action `turnOff`), like a
  duplicate, so a closed tab cannot leave it on. Fails that, `isLeftOn` comes back and a message says
  it stayed on.

- **Frozen copy and HA's stale reference** (seen on 2026.12.0): moving an automation onto a blueprint
  whose filled-in config is the same as before (the frozen copy `<name>_vN.yaml`) keeps HA's old
  entity and its reference until a restart; HA then deletes the copy although it is in use. Save
  three times: on the copy, once with a changed description, then back. Probe and note in
  [ha-compatibility.md](../ha-compatibility.md).
- **Free file names from `BlueprintsService.paths`, not `list`:** `list` asks HA once more per
  blueprint who uses it (for the list column). The import preview and saving an own blueprint or a
  frozen copy need only the paths of one domain (`takenPaths`).
- **Version recipes are read once per list:** `blueprintVersionsStore` keeps the recipe of each
  version (`<blueprint>#<number>`) while the version list stays the same. A failed read is not kept,
  and another list (a version saved, the blueprint deleted and made anew, starting at 1 again) drops
  them. A move that stops half way reads the dialog's rows again, so the ones already moved are gone
  from it and a second click does not send them again.
- **Standing still is read from unavailable flows:** HA cannot set up a flow whose blueprint is missing,
  broken or lacks a required value; HomeAce looks only at `unavailable` automations and scripts and
  reads their stored config (automations.yaml / scripts.yaml by registry `unique_id`), which still
  names the blueprint. A YAML flow without unique ID is not found. Probed on HA 2026.12.1 (internals
  `blueprint-probe/probe16.mjs`): a missing file, a broken file and a new required input make the
  automation and the script `unavailable`, the registry keeps the `unique_id`, the stored config keeps
  the path; the backend against that HA showed "fehlt" and all four "Steht still" with the right reason.
  The demo has `automation.dryer_done` for it.
- **Overwrite only on purpose:** `blueprint/save` refuses an existing path without
  `allow_override: true`; HomeAce never overwrites silently.
- **HA refuses some originals itself:** e.g. a `target` selector with `area: {}` ("not a valid
  option"). HA validates selectors on save; HomeAce shows HA's answer.
- **`trigger_variables` take fixed values only** (HA 2026.12): a bridge there is fine, a formula is
  not; `valueModesAt` says so per place.
- **What a draft knows by path moves with its step** (review 16.12., finding 2): `OwnDraft.missing`
  (fixed values still without a value: "1 fester Wert fehlt", saving locked) and the places of an
  ingredient made fixed (`was`) are paths of the flow. A step moved, deleted, added or copied, or a
  place for own steps made or undone, shifts them; dropping the list made saving free and wrote
  `brightness_pct: null`. `followPlaces` (`utils/blueprints/followPlaces.ts`) puts a mark of its own
  at each such path, runs the change, reads the paths back where the marks went and puts the values
  back (also in steps that left the flow); a mark that left with its step drops out, a copied step
  keeps both. A value typed in (`set`) ends a missing one, an empty one does not. A path inside a
  marked value rides on that mark. **Such a value has a field in the flow** (0.17.0), the one of its
  kind, orange like any field that is asked for: the recipe page hands `OwnDraft.missing` to the flow
  (`missingPaths` of `toDisplayFlow`; `classicValues.ts`, `askingChip` in `fieldChips.ts`). Without one
  only "Verwerfen" helped. A `null` in any other flow stays as it was. `ownBlueprintFill.spec.ts` has
  the kinds of places. The window starts as for a field not set, and "Übernehmen" takes also what it
  starts with (`ChipEdit.isAsked`). **Places HomeAce makes no ingredient of** (0.17.3, rest of Session
  114), in files written by hand: a part of a duration (`delay: {minutes: !input x}`), a step written
  alone instead of in a list (`sequence: {delay: !input x}`, the flow view shows no block for it), a
  value inside nested data (`rgb_color: [!input r, 0, 0]`). `withMissingFields`
  (`utils/blueprints/missingFields.ts`, called by `useRecipeFlow`) gives each missing path no chip
  asks for a chip on its innermost block (a whole list written as one step: the first block of its
  list), named and edited like the ingredient that stood there (`was`), writing exactly at the path;
  so it has its tile under "Fest eingestellt" too. **The duration's own chip beside it leaves the
  part out** (0.17.3, Fund 89; before: "Warten null min" next to the orange "Wartezeit Minuten"):
  the part reads as a value not set yet, the orange field stands for it; what is left shows as
  usual ("1 h"), and with only zeros left the duration has no chip, as one not set at all
  ("Warten" and the orange field alone). `withoutWaitingParts` in `classicValues.ts`. An empty part
  in any other duration reads "– min", never "null" (`durationPartsText` in `utils/flow/formatValue.ts`).
  Test: `utils/flow/__tests__/durationEmptyPart.spec.ts`; click case 135. **While the part is still an
  ingredient** it reads the same, with the ingredient's chip (0.17.3, Fund 91; before: "Warten [Lange
  Minuten]", the fixed "1 h" was gone, since the chip of the whole duration became the ingredient's):
  "Warten 1 h [Lange Minuten]", each ingredient among the parts a chip of its own, after what is
  fixed. `recipeDisplayFlow` hands the flow view `isPlace` (a whole marker, `utils/blueprints/inputMarks.ts`);
  `withoutWaitingParts` leaves such a part out, `placeParts` makes its chip; only in durations (`delay`,
  `for`, `timeout`). Test: `utils/blueprints/__tests__/recipeFlowDurationPart.spec.ts`.
  `followSet` ends a missing value also when a value set above it fills it (the whole duration given
  again; the same whole with the part still `null` keeps it), when a `null` HA reads as a value is
  set (`NULL_FIELDS`: "beliebiger Zustand"), and when it was cleared because its opposite field got
  the value ("ist nicht": `not_to` written, `to` taken out; `OPPOSITE`). A value cleared otherwise
  stays missing. `ownBlueprintFillByHand.spec.ts` has these places. The automation's places of a new blueprint (`origins`,
  counter-review G14) follow the same way, into the default of a place (`@<key>.0.delay`) and
  back; a copied step keeps them too. Their marks stand only on plain values
  (`canCarryMark`): never on a formula or an `!input` (`dropUnused` reads them), `null` (HA's
  empty list, `asList` would make it a step) or `enabled` ("Deaktivieren" reads it). A missing or
  opened value at `enabled` still follows its step: its mark stands beside the key, under a key of its
  own (`besideKey` in `followMarks.ts`, 0.17.0), so "Fest", then "Deaktivieren" switches the step
  off. An ingredient used only at `enabled` and made fixed without a value switches its step on instead
  of counting as missing (`valueWhenFixed`): no chip could ask for that value. **A step keeps
  its place in the automation only by its plain values** (G14 review, H1): a wait whose one value is
  an ingredient carries none. So the places of an ingredient made fixed (`was`) follow into a
  place's default and back too (it opens again with its key and value; `reopenPaths` passes over
  paths in a default), and a `set` gives the plain values of what it wrote the place its step had
  (`keepPlaceOnSet`: `{days: 1}` set as `{hours: 24, …}` stays the automation's).

## Tests

`core/blueprints/*/__tests__/` (one per folder: `import/`, `form/`, `recipe/`; the shared `fixtures.ts` stays in `core/blueprints/__tests__/`) (run with the frontend's tests): gate, reader, recipe round trips
(blueprint → recipe → blueprint, automation → recipe → automation), formulas, substitute, value
modes, YAML writer output (no raw NEL, LS, PS, C1), actions of a flow, form model, presets,
"Je nachdem" with the dry run, live result, coverage. Versions (package 6):
`utils/blueprints/__tests__/versionTargets.spec.ts`, `recipeVersionLines.spec.ts`, `thingNames.spec.ts`, the fold in
`blueprintList.spec.ts`, `components/blueprints/versions/__tests__/VersionTargetDialog.spec.ts`; backend
`own-blueprints.service.spec.ts` (behind, version marks), `checkup-analysis.spec.ts` (behind),
`editor.service.spec.ts` (running). Frozen copies found without a history (0.17.3, Fund 118): backend
`own/found-copy.spec.ts` (`unfrozenTexts` in five languages, `copyNameOf`, finding, marks and `isForeign`, what is kept aside,
the built history and `isHistoryOf`), `own-blueprints.service.spec.ts` ("frozen copies found without a
history": building 6, 7, 8 + 9, a copy refused, "Hall light v2" apart, ru and a renamed copy, keeping
aside, a second look, a history with a real save, another app's copy offers no moving on, `foreignCopies`, building on the copies after a restart, two first
looks at once, `isCreated`, the log line of a copy's history with saves),
`file-own-history.repository.spec.ts` (`putAside`), `checkup.service.spec.ts` (`olderVersionsOf` leaves
another app's copy out),
Fund 85 in `own-unfinished.spec.ts` (a created history is never built again); frontend
`BlueprintVersionsRebuilt.spec.ts` (the hint), `BlueprintVersionsTimeUnknown.spec.ts` and `BlueprintVersionDialog.spec.ts` ("Zeit unbekannt", Fund 119; backend: `found-copy.spec.ts` the flag and `isHistoryOf`, `own-blueprints.service.spec.ts` test 1 a later save without it), `useFromBlueprint.spec.ts` (no copy in the menu),
`EntryBlueprintLink.spec.ts` and `BlueprintUsersForeign.spec.ts` (no "umstellen" for another app's copy),
`BlueprintVersionsForeign.spec.ts` (the line of another app's copies),
`blueprintList.spec.ts` (`isForeign` in `older`); click case
181 (internals). Point 6: `slotSteps.spec.ts`,
`components/blueprints/recipe/__tests__/SlotLane.spec.ts`, `SlotLaneEditing.spec.ts` (moving between
two steps, a description, kept folds, the event line), `FillYamlField.spec.ts`; backend
`check/yaml-value.spec.ts`, `run-in-worker.spec.ts` (YAML in the worker), `blueprint-values.spec.ts`
(slot shape). The demo's `demo/field_zoo.yaml` has one of each kind of field (several options,
a text over several lines, a password, a formula …); `demo/light_on_motion.yaml` has a YAML field
("Light settings") and a place for own steps ("Also do", shown as the place itself since 0.17-Fund 15, no "Nacheinander" around it).
Places made in an own blueprint (0.17-Fund 15): `core/blueprints/recipe/__tests__/slots.spec.ts`,
`utils/blueprints/__tests__/slotNames.spec.ts`, the form round trips in `recipeFlow.spec.ts`,
`stores/__tests__/ownBlueprintSlots.spec.ts`; backend `check/slot-check.spec.ts` (the server's check). Dragging onto tiles: `utils/blueprints/__tests__/tileDrop.spec.ts`,
`composables/dragDrop/__tests__/deviceDrag.spec.ts` (a device refused on areas, flows, scenes, groups; a
blueprint filled in on a folder, refused elsewhere); the tile of a place (Fund 26):
`utils/blueprints/__tests__/slotTileDrop.spec.ts` (each kind of place, the open entry) and
`components/blueprints/recipe/__tests__/SlotTileDrop.spec.ts` (light, sign, menu at the tile, grey reason, several places,
a place without a lane; Fund 28: a drop on the tile of a place and on any other tile leaves the
marking, the list's "Passt zu", search and filter, only the click marks; Fund 36: a folded flow stays
folded and an open one does not move, the menu opens at the tile, the tile flashes, a tile of "Das
brauchst du" moves nothing either, a drop into the lane itself still brings its step into view, "Zur
Stelle" afterwards; Fund 37: a click on a row of the place's list goes to the tile while the flow is
folded, to the lane while it shows), `utils/blueprints/__tests__/slotEnds.spec.ts` (lane before
tile, a drop always at the tile), the list of such a place in `BlueprintFillList.spec.ts`, click cases 91 and 102
(internals). Long list: `utils/blueprints/__tests__/groupByArea.spec.ts`; a newer HA (Fund 27):
`core/blueprints/import/__tests__/haVersion.spec.ts`, `components/blueprints/__tests__/NewerHaNote.spec.ts`, the preview in
`BlueprintImport.spec.ts`, HA's refusal in backend `blueprint-flows.service.spec.ts`;
the read a drop waits for: `stores/__tests__/blueprintsStore.spec.ts`. Sharing:
`core/blueprints/recipe/__tests__/privateBits.spec.ts`, `identity.spec.ts`,
`utils/blueprints/__tests__/shareBits.spec.ts`, `components/blueprints/__tests__/BlueprintShare.spec.ts`,
`OwnIdentityCard.spec.ts`, the identity changes in `stores/__tests__/ownBlueprintStore.spec.ts`,
`components/common/__tests__/CodeEditor.spec.ts` (read-only, framed lines); backend
`check/share-round-trip.spec.ts` (the round trip), `own-blueprints.service.spec.ts` (author and
source kept, other sources refused). Click case 59 "Blueprint teilen" (internals). The mode row
(0.17.0 demo finding 2): `core/blueprints/recipe/__tests__/mode.spec.ts` (automation → file → switched
automation), `stores/__tests__/ownBlueprintMode.spec.ts` (draft, save line, back to saved),
`components/flow/__tests__/FlowViewMode.spec.ts` (changeable in an own blueprint, read-only else, an
automation's own mode), `components/entries/detail/__tests__/EntryFlowTabOwnMode.spec.ts`, backend
`editor.service.spec.ts` ("own mode"). No click case for the own mode: neither the demo nor the
throwaway HA has such an automation, and the app cannot write one.
