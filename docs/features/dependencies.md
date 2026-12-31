# Dependencies

The "Abhängigkeiten" tab of every entry: what it **uses** (grouped by role) and who **uses it**. The same
index feeds the derived [areas](areas.md), the rename references and the disable / delete dialogs.

## Index

`buildDependencyIndex` (`backend/src/dependencies/dependency-analysis.ts`, pure) maps every user
(automation, script, scene, group) to the entities it names, with roles:

| Role | Meaning |
| --- | --- |
| `trigger` | a trigger listens to it |
| `condition` | a condition (or a wait, or the `if` of an action) checks it |
| `action` | an action switches or sets it |
| `member` | a scene or group contains it |
| `value` | a template reads its value |
| `call` | an action starts it (script, scene, automation) |

- `collectRoleRefs` walks a flow config with the context trigger / condition / action. Inside actions,
  `CONDITION_KEYS` (`if`, `conditions`, `condition`, `while`, `until`, `wait_for_trigger`) switch to
  condition. A wait's `on_complete` / `on_timeout` stay actions.
- Inside templates, only IDs of entities that exist count (`isKnown`), so a word like `states.sensor` is
  not taken for one.
- Scripts called by their key (`script.<key>`, which stays when the entity ID is renamed) are mapped to
  their entity ID.
- No HA API for this: `search/related` would need one call per entry and knows no roles.
- **Flows disabled in HA** (registry `disabled_by`, 0.17.3, Fund 111): HA does not set them up and does
  not hand out their config, so the snapshot reads them from their files into `disabledConfigs`, apart
  from `configs` (`snapshot/home-snapshot.service.ts`, `editor/disabled-stored.ts`; one from a blueprint
  filled in by HA). This tab, the disable and delete dialogs and the entity ID references count them
  (`DependenciesService.indexWithHelpers`, `withDisabled`). **Who reads the snapshot decides on
  purpose:** the area view, the sorting tool, the battery list, the label usage and the blueprint
  stand-still check read `configs` only and so go without disabled flows on a real HA, as before.
  The check-up reads `disabledConfigs` for its card "Unbenutzter Helfer" only (0.17.3, Session 154):
  a helper a disabled flow names is used, so the card and this tab say the same. A disabled flow outside automations.yaml / scripts.yaml cannot be read (HA sets it up only once it
  is enabled and hands out no other file; measured on HA 2026.12.3, Fund 116). It is not left out
  without a word any more: the snapshot names such flows (`disabledUnread`), the answer carries them
  as `unread`, and the tab says below "Wird benutzt von": "Nicht gelesen: „A“, „B“. Deaktivierte
  Automationen und Skripte außerhalb von automations.yaml / scripts.yaml gibt Home Assistant nicht
  heraus; ob sie das hier benutzen, bitte selbst prüfen." (`deps.unread`, in the place and look of the
  dashboards hint). "Entity-ID ändern" gets them among its references (`isUnread`, with `isFailed`
  for a read that failed) and says the same line below its rows, not a row each (owner 23.12.;
  before: one row per flow, "deaktiviert und für HomeAce nicht lesbar: bitte selbst prüfen").
  **"In no file" is only HA's answer "not found"** (0.17.3, counter-review of Session 154): a read of
  the file that failed (time limit, answer too large, an error of HA) is told apart, in
  `DisabledFlowFiles.filesOf` (`failed`, not kept, logged) and in the snapshot (`disabledFailed`).
  Such a flow is not read either, so it is in `unread` too, with `isFailed: true`, and gets its own
  line: "Nicht gelesen: „A“. Home Assistant hat beim Lesen nicht rechtzeitig geantwortet oder einen
  Fehler gemeldet; ob sie das hier benutzen, bitte selbst prüfen." (`deps.readFailed`). Opening such
  a flow answers HA's own error ("did not answer in time", "not reachable", "too large"), never
  `FLOW_DISABLED_ELSEWHERE`.
  **One hint for every list of users** (`components/dependencies/UnreadFlowsHint.vue`, the list from
  `snapshot/unread-flows.ts` `unreadFlowsOf`): this tab, the dialogs "Deaktivieren" and "Löschen" of
  entries and "Deaktivieren" of entities (below the users, `AskedUsersNote.vue`), "Anzeigen als …", the check-up card "Unbenutzter Helfer" (below its rows, from
  `GET /api/checkup` `unread`), and the dialog "Entity-ID ändern" (below its rows under "Verweise",
  from the references themselves, `components/entries/RenameReferences.vue`; with nothing else to
  list it stands below "Kein Ablauf … benutzt diese ID."). The banner "Wird nirgends benutzt" on a helper does not say
  it; the tab beside it does.
- **A dialog that names the users waits for them** (0.18, `composables/dependencies/useAskedUsers.ts`):
  "Löschen", "Deaktivieren" (entries and entities) take the open entry's dependencies from the store, else
  ask themselves. Until the answer is there the red button is locked (`is-waiting`: Escape still leaves);
  after 300 ms a line says that HomeAce is still looking. No answer: the dialog says it could not check
  and the button works, so an error never keeps you from deleting. "Anzeigen als …" asks the same way but
  waits for nothing, the users keep the switch. The robot must wait for `.confirm-dialog__danger:enabled`.
- **Each file is read once and kept** (`editor/disabled-flow-files.ts`, 0.17.3): HA hands a file out
  one flow at a time and parses the whole file for each (measured on HA 2026.12.3 with 50 disabled
  automations in a file of 310 KB: 4.5 s per snapshot instead of 0.7 s, on every change in HA). So
  `DisabledFlowFiles.storedOf(registry)` reads each disabled flow once, one after the other per file,
  and keeps it (also "the file does not have it") until the file may have changed: HomeAce wrote or
  deleted it (`storedWritten$` of the editor repository, at once), HA loads its files again
  (`automation.reload` with `id`: that one; without, or `script.reload`: the kind; seen as the event
  `call_service`, which HA's own editor causes after every save, and which the fake HA sends too), or
  the connection was gone / an event was dropped (everything). Each of these also makes the snapshot
  read again (`changed$`). A file changed by hand counts from HA's next reload on, like for a flow HA
  has set up. The snapshot has both: `disabledStored` (as in the file; the blueprint page reads which
  blueprint a disabled flow runs on there) and `disabledConfigs` (a blueprint filled in, asked from
  HA per snapshot, no file read).

## Where what lives

| What | File |
| --- | --- |
| Index, `GET /api/dependencies/:entityId` | `backend/src/dependencies/dependency-analysis.ts`, `dependencies.service.ts`, `dependencies.controller.ts` |
| Tab: uses by role with device names and live state, "+2 weitere", used by; the entity ID in the second line of a use with "Technische Details" or when another active entity has its full name (0.17.3, `isDoubleName` from `lookupsStore.doubleNameIds`) | `frontend/src/components/dependencies/DependencyView.vue`, `DependencyUseRow.vue`, `DependencyUserRow.vue` (also in the delete dialog) |
| The formulas of the template helpers, read once and kept | `backend/src/helpers/templates/template-formulas.service.ts` |
| "Nicht gelesen: …" under every list of users | `frontend/src/components/dependencies/UnreadFlowsHint.vue`; `backend/src/snapshot/unread-flows.ts` |
| Store (loads with the open entry, refreshes after live changes) | `frontend/src/stores/dependenciesStore.ts`, `services/dependenciesService.ts` |

## Rules

- The detail header badge counts uses + users of the open entry.
- If the check-up banner already names gone or unavailable entities, the tab leaves out its summary line
  (`hasFindingBanner`).
- A use that no longer exists says where to fix it, after the kind of the open entry (`goneHintKey`):
  a scene under "Zustände", a group in Home Assistant, automations and scripts in the flow.
- Entity-ID matching is on whole IDs (`ENTITY_ID` regex). Keep it in step with
  `checkup-analysis.ts` `collectEntityRefs` and `core/entityIdRefs.ts`.

## Groups

A group is named like its members (`light.living_room`), so its entity ID does not tell. `backend/src/groups/`
knows three kinds:

| Kind | Recognized by |
| --- | --- |
| old groups | the entity ID `group.…` |
| group helpers | `platform: group` in the entity registry |
| groups from YAML without `unique_id` | no registry entry, a kind HA can group, and a list in the attribute `entity_id` |

Other entities list members too and are left out: templates may set any attribute, and an integration's own
groups (Hue, MQTT …) follow when a member is renamed.

HA shows the members in the state, but not while the group is unavailable or disabled. Only then HA is asked
about the one entity (WS `search/related`, from HA 2026.11 on it names such groups); before that they are not
found. Where it counts: renaming (named as a place to adjust by hand), this tab, deleting, and "used nowhere"
in the check-up. The area view, the battery list and "Entitäten einsortieren" go without group helpers: there a
group would sort entries into areas and folders by its members, or add devices to the battery notification.

## Template helpers

A template helper (a config entry of the integration `template`, all 20 kinds) uses every entity one of its
stored formulas names, the availability and the actions of a switch or cover included (0.18.0, Fund 201;
before, HomeAce said "Wird nirgends benutzt" about a number helper that only such a formula read).

- **Roles:** `value` for what a formula reads; in its actions the roles of a flow (`action`, `condition`,
  `call`). `templateHelperIndex` in `dependency-analysis.ts`; a text counts as a formula with `{{` or `{%`,
  and only IDs of entities that exist count.
- **Reading:** HA hands the formulas out only in the options dialog of each helper, one dialog per helper.
  `TemplateFormulasService.of(registry)` reads each helper once and keeps it until its config entry has
  another `modified_at` (asked every time with `config_entries/get`, one call), 4 dialogs at a time, and
  closes every dialog. It only reads. It is **not** part of the snapshot, so the snapshot does not wait for it.
- **Not read:** after 5 s the answer goes out without the rest, which is read on and kept for the next time.
  A helper that is late, or whose dialog HA refuses, is in `unread` with `isFailed: true`: "Nicht gelesen: …"
  below every list of users, and below "Wird nirgends benutzt" on the helper.
- **Where it counts:** this tab (both directions), deleting, disabling, "used nowhere" in the check-up, and
  "Entity-ID ändern", which names it as a place to adjust by hand ("Template: bitte selbst anpassen").
  The area view, the battery list and "Entitäten einsortieren" go without, for the reason of the group helpers.
- **Not seen:** templates in YAML files (HA hands them out nowhere; the texts say so beside the dashboards),
  and an ID a formula puts together itself (`states('input_number.' ~ name)`).
