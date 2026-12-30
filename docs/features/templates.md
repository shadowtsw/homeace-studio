# Formulas (templates) and the formula window

HA's Jinja templates (`{{ … }}`, `{% … %}`), called "Formel" in the app. Since 0.17 (pool #7) the
flow shows two simple patterns in words, any other formula as written, marks a formula red when it
names an entity HA does not have, and edits every formula in one window with HA's "Ergebnis jetzt".
Template helpers (K4, 0.17) use the same window.

Owner's decisions: dummy version 75 part 1–2 (08.12.2026, "Templates lesbar", "Ergebnis jetzt"),
"Formel-Fenster entschieden" (08.12.), the red mark and "In Formel einfügen" for other entities
(09.12.). Words are in the change log of the planning file.

## Where what lives

| What | File |
| --- | --- |
| The two patterns, entity IDs in a formula, unknown IDs, "Meintest du …?", the insert snippet | `frontend/src/utils/templates/formulaPatterns.ts` |
| The state or an attribute of the chosen entity: the choice, its snippet, the way back from the text | `frontend/src/composables/flow/useFormulaAttributes.ts`, `frontend/src/utils/templates/attributeFormulas.ts`, `frontend/src/composables/texts/useAttributeValueText.ts`; backend `lookups/attributes.controller.ts` ([../api.md](../api.md#get-apientitiesentityidattributes)) |
| HA's result as one line ("✓ wahr", "22,5", lists as JSON) | `frontend/src/utils/templates/resultText.ts` |
| Marking formula chips in the flow (pattern, formula, red) | `frontend/src/utils/flow/markFormulaChips.ts`, used by `composables/flow/useDisplayFlow.ts` |
| The chip itself (`formulaLook`) | `frontend/src/components/flow/FlowBlockChip.vue` |
| The formula window | `frontend/src/components/flow/FormulaEditor.vue`, inside `ChipEditorPopover.vue` for `editor.type === "template"`; what it knows about the formula's place is `FormulaUse` (`types/flowChips.ts`). Also for a value while filling in a blueprint (0.18, [blueprints.md](blueprints.md)) |
| The switch "Fester Wert · Helfer oder Formel" of a value in an action (0.18) | `frontend/src/utils/flow/toDisplayFlow/formulaWay.ts` (`withFormulaWay`), set in `fieldChips.ts` (`takesFormula`) and for `repeat.count` in `actions.ts` |
| The lines under the formula: a blueprint's, and what an action does while an entity is out | `frontend/src/components/flow/FormulaNotes.vue`, `frontend/src/utils/templates/formulaOutage.ts` (`outageOf`) |
| "Ergebnis jetzt": typing pause, newest wins | `frontend/src/composables/templates/useFormulaResult.ts`, `services/templatesService.ts`, `constants/templates.ts` |
| The picker button (shared with "+ Mitglied") | `frontend/src/components/common/EntityPickButton.vue` |
| What HA has (IDs and domains), null until loaded | `knownEntities` in `frontend/src/stores/lookupsStore.ts` |
| Backend: `POST /api/templates/render` | `backend/src/templates/` (see [../api.md](../api.md#post-apitemplatesrender)) |
| Demo: a small reader for simple formulas, no `eval` | `backend/src/demo/fake-ha/templates.ts` |

## Call chain

```text
flow chip  ── toDisplayFlow → markGoneChips → markFormulaChips(known, names)   (text only, no request)
             FlowBlockChip: "Wert von [X]" · "[X] ist an/aus" · ƒ formula · red with reason on hover
click      ── ChipEditorPopover → FormulaEditor (v-model = the text "Übernehmen" sends)
               EntityPickButton → "In Formel einfügen" → CodeEditor.insertAtCursor
               useFormulaResult: 450 ms pause → POST /api/templates/render → HA render_template
```

## Rules

- **Never rewrite what the user did not touch.** The patterns are only read; the config keeps the text
  as it is. A pattern needs the exact form: `{{ states('x') | float }}` (no default, no arithmetic) or
  `{{ is_state('x', 'on'|'off') }}`, spaces and either quote allowed. `| float(0)`, `+ 1`, text around
  it: a formula.
- **Which chips:** every chip whose editor is the template editor and whose value is a template, and a
  read-only chip whose text is one. Entity chips never. Blueprint recipes keep their own formula look
  (`chip.formula`, ingredients).
- **In an own blueprint** the same window opens (0.17.2, Fund 72): for an empty formula field, for a
  formula without an ingredient, and through "Ändern" next to one that reads ingredients. There HA
  cannot compute it: the ingredient's variable only exists in an automation made from the blueprint, so
  nothing is asked and "Ergebnis jetzt" says which ingredient it depends on (`ChipEdit.variables` →
  `FormulaResult.inputs`). A trigger's formula (`isEarly`: under `triggers`, as in core
  `triggerBridges.ts`) gets one grey line more under the hint, before "Übernehmen" (0.17.3, Fund 84;
  owner: a hint, no modal): "Ein Auslöser liest „Grenze“: Dafür geht dann nur ein fester Wert, kein
  Helfer und keine Formel." Saving moves the bridge to `trigger_variables`, where HA computes no helper
  (Fund 77), so the ingredient takes none any more. The line stands in the blueprint's notes room
  (below, since Session 140), so the window does not jump while the formula reads no ingredient.
- **A value of an action, fixed or as a formula** (0.18, owner 29.12.): the window of a number, text,
  choice, yes/no or single state under `data` of an action, and of `repeat.count`, has the switch
  "Fester Wert · Helfer oder Formel" on top (`ChipEdit.variants`, keys `fixed` and `formula`, the same
  switch as "Feste Zahl / Wert einer Entität"). Which side opens says the value; there and back changes
  nothing, each side keeps what is typed until the window closes, and an empty side leaves the old value
  ("Übernehmen" just closes). The cursor goes into the field of either side. In place of a formula, a plain
  number typed where HA describes no field is saved as a number (`ChipEdit.isUndescribed`), but only
  when the number reads the same written back: "+49…", "1.000", "2.10" and "007" stay the text that was
  typed. The window has the formula window's size from the start, so switching never resizes it. No
  switch: triggers and conditions, also inside an action's steps; durations, times and dates (the unit of a
  formula is open), icons, objects, lists, areas and entities; `continue_on_timeout` and `error` (HA
  refuses a formula there, measured on 2025.8.0 and 2026.12.3).
- **What an action does while an entity is out** (0.18, measured on both versions): under the formula of a
  value HA sends (`ChipEdit.isSent`) stands what `outageOf` knows for sure. `| float` / `| int` without a
  default ends the run at this step; with a plain number as default it counts with that; `states('…')`
  printed as it is sends the word "unavailable", which ends the run as well where HA takes only a number
  (`ChipEdit.isNumberOnly`; not for a script's field, a script gets the word) or no word at all
  (`isWordRefused`: yes/no, a time, a duration while filling in a blueprint); `isBeforeRun` (an
  ingredient the blueprint reads as a variable) says that the run does not start, and nothing about a word
  that only fills the variable; `is_state(…)` is no, for "off" as well. A formula that looks after it
  itself (`has_value`, `is_number`, "unavailable", "unknown") or computes its default gets no line; such
  a word inside an entity ID (`sensor.unavailable_entities`) does not count (`withoutEntityIds`). None at `repeat.count` yet, where an unavailable count
  ends the run as well.
- **An attribute** (0.18, Fund 160): beside the chosen entity stands `SelectField` with "Zustand" first
  (what "In Formel einfügen" did before), then the entity's attributes by name with their value right now
  in grey; another entity starts with "Zustand" again. Names as in a trigger's "Attribut"
  (`useAttributeText`), without what a state condition leaves out (`hiddenAttributes`); two with the same
  name show their keys. Only texts, numbers and yes/no; a moment reads "Morgen, 03:00", the formula gets
  what HA has. "gerade nicht da": no value right now, as the extras of a schedule's other blocks or the
  brightness of a light that is off. A password helper's state reads "verdeckt" there
  ([helpers.md](helpers.md#password-helpers)). The snippet is `state_attr('…', '…')`, with
  `| float` only where HA takes nothing but a number. The choice stands there from the start, switched off
  until an entity is chosen, and the row has fixed columns, so choosing moves nothing. While the attributes
  load, "Die Attribute werden geladen …" stands in place of the hint under the result. What opens something
  (a token, a password, an address with a key) never leaves the backend ([api.md](../api.md)).
  The name comes from outside and may hold anything, so `quotedText` escapes the apostrophe, the backslash,
  control and invisible characters and Jinja's own signs (measured on 2025.8.0 and 2026.12.3).
- **An attribute that is missing** (measured on both versions) is worse than a state that is out: HA reads
  None. `| float` without a default ends the run at this step, and so does `{{ state_attr(…) }}` alone, even
  in a text; joined with other text, or handed to a script as it is (`isTakenAsIs`), it sends the word "None"; `| float(0)` counts with 0; `is_state_attr` is
  no; counted with (`+ 1`) it ends the run. The line stands under every formula of an action that reads an
  attribute, not only while the attribute is missing (owner 29.12.: a schedule's extras come and go by the
  hour). None where the formula asks for it itself (`is not none`, `if state_attr(…)`, `or`).
- **A thing of this home in a blueprint's formula** (0.17.3, Fund 95, owner 21.12.): "In Formel
  einfügen" (or typing) puts a fixed entity ID into the formula; every automation from the blueprint then
  reads exactly that one, and where the blueprint is shared it does not exist. The window of a formula in
  a blueprint's flow (`ChipEdit.variables` is set for every formula chip of a recipe, also without
  ingredients to read) says so under the hint: „„Wohnzimmer Temperatur“ steht fest in der Formel: Jede
  Automation aus dieser Blueprint liest genau dieses Gerät. Für ein Gerät je Automation nimm eine
  Zutat.“ (several: „… stehen fest …“). Counted are the IDs `entityIdsIn` reads that the home has, not
  `sun.sun` and `zone.home` (`SHARED_ENTITIES`). It shares one room with Fund 84's line
  (`data-formula-notes`, `FormulaNotes.vue`): three lines from the start in every formula window of a
  blueprint or of an action's value, five where both or two sentences of a blueprint can stand (a
  trigger's, `isEarly`; an action's value in a blueprint), longer ones scroll, an empty line takes none of
  it, so the window never grows while typing. This sentence not in plain automations and helpers (no
  `variables` there).
- **Red (owner 09.12.):** a formula is red when it names an entity HA does not have, decided from the
  entity list the app already has (`lookups.knownEntities`: enabled and disabled entities and the
  entries), **never** by asking HA in the background. Only IDs in quotes or after `states.` count, and
  only of a domain HA has (a quoted "image.png" in a home without images is text). While the entity
  list is not loaded nothing turns red; a flow with formulas loads it once (`loadEntities`). Errors only
  HA finds (a typo in a filter) show in the window under "Ergebnis jetzt".
- **"In Formel einfügen" (owner 09.12.):** a number (`counter`, `input_number`, `number`, a sensor with
  a unit or a numeric state) → `states('…') | float`; on/off (`binary_sensor`, `input_boolean`, `light`,
  `switch`, … by domain) → `is_state('…', 'on')`; anything else (text sensor, person, selection) →
  `states('…')`. Nothing is hidden. An empty formula gets `{{ }}` around it; otherwise the snippet goes
  to the cursor. The owner wants to see in real use how this works; it is on the test list.
- **"Ergebnis jetzt":** only the open window asks, only for the person typing, after 450 ms without a
  key; a newer text makes every older answer void (`asked` counter in the browser, `superseded` in the
  backend). Empty or longer than 10,000 characters: not sent. HA's error is plain text. The backend
  passes at most 2,000 characters of the result on (`isCut`), the page shows 300. No answer: "Gerade
  nicht abrufbar", saving still works. Nothing blocks "Übernehmen": HA decides what it takes.
- **"Meintest du …? Ersetzen":** for each unknown ID (at most three) the closest ID HA has, at most three
  letters away and only when no other is equally close. Replacing only on a click; it changes the ID
  where it stands as one (in quotes or after `states.`).
- **Layout (owner 08.12.):** picker and "In Formel einfügen" on top, `CodeEditor` (Jinja2, 7 lines)
  below, then a blank line, "Ergebnis jetzt", a blank line, "Beobachtet". One fixed size
  (520 × min(520 px, 82 vh), on a phone min(620 px, 82 vh)), the result box scrolls but keeps
  room for its first line; "Übernehmen" stays at the bottom.

- **The page stays still (0.17 find 6):** while the window or the picker of `EntityPickButton` is open,
  `usePageScrollLock` holds the page behind; the window and the picker carry `data-own-scroll`, so
  their lists, the code editor and the result box still scroll.
- **Demo:** "Terrace evening mood" (script) shows "Wert von Terrace brightness at night"; "Preheat the
  bathroom" has a formula condition that stays a formula. The unused helper "Office target
  temperature" stays unused on purpose (an example of the check-up and its tests).

## Pitfalls

- `strict: true` in HA: `states('unknown.x')` is still `unknown`, not an error, so the red mark and
  "Meintest du …?" come from the app, not from HA.
- The chip's words come from one message with `{name}` ("Wert von {name}", "{name} ist an"); the order
  differs per language, so the chip splits the message at the name instead of gluing words.
- Escape closes the window like every popup, also from inside the code editor (CodeMirror's "Escape,
  then Tab leaves" does not apply here).
- The picker in the window is `EntityPickButton`, as "+ Mitglied" of groups. Click probes 32 and 33
  find it by `:is(.entity-pick, .group-member-picker)`, so they run against older images too.

## Not yet

- Durations, times and dates of an action have no switch to a formula yet (which unit a formula gives is
  open); one that already holds a template opens the window.
- Template helpers (K4) are in 0.17.0: [helpers.md](helpers.md#template-helpers). Their tab shows the
  formulas of the kinds changed in HA with their result, without "Meintest du …?". A rename of an
  entity does not change the IDs inside a template helper's formulas yet.
