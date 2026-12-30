# API

All routes are under `/api`. Every response uses one envelope:
`{ message, error, data }`. `message` is always a message ID; the texts live in the
backend catalog (`GET /api/messages`). Below, "returns" means the content of `data`.

**While Home Assistant starts** (0.18), `GET /api/entries` and `GET /api/entities` carry one more field beside
`data`: `isHaStarting: true`. HA said so itself (`get_config`, asked with every read of these lists): something
may be missing from `data` without being deleted, e.g. an automation from YAML without `id`. Whoever takes
"not in the list" for "gone" waits for an answer without the field. It is left out at every other time, and when
HA does not say. In code: the handler returns a `HaList` (`common/api/ha-list.ts`), the envelope interceptor puts
the field beside the items; in the frontend `apiFetchList` and `LIST_STATE` (`utils/live/haList.ts`).

**Who is who** (0.18): the items of the same two answers carry `registryId`, HA's own ID of the registry entry (32 hex
characters). It stays when the entity ID changes and tells an entry from another one that was given its entity ID, so
the frontend compares two lists by it (`utils/entries/listChanges.ts`). Left out for what is only a state in HA.
Every save and every action on one entry names it, too, in the header `X-HomeAce-Registry-Id`: saving, deleting, a new
entity ID, moving, duplicating, running, on and off, favorite and note, an earlier version, "Schalter als …". When
another entry has the `:entityId` of the path by now (for `helpers/switch-as`: the `switchId` of the body), nothing is
done: `409` with an ID of the family `ENTRY_HANDED_ON…` (`params.entityId`). All start "Diese Entity-ID gehört in Home
Assistant inzwischen einem anderen Eintrag." and end with what did not happen:

| Message ID | End | Routes |
| --- | --- | --- |
| `ENTRY_HANDED_ON` | "Nichts gespeichert." | save places (`@SavePlace()`) |
| `…_CHANGE` | "Nichts geändert." | all others without a line here (new entity ID, area, "Deaktivieren" …) |
| `…_DELETE` | "Nichts gelöscht." | `DELETE` of flows, scenes, helpers |
| `…_MOVE` | "Nichts verschoben." | `move` of an entry or a plain entity |
| `…_DUPLICATE` | "Nichts dupliziert." | `duplicate` |
| `…_RUN` / `…_SWITCH` | "Nichts ausgeführt." / "Nichts geschaltet." | `run` / `turn-on`, `turn-off` |
| `…_RESTORE` | "Nichts zurückgeholt." | `versions/:entityId/:versionId/restore` |
| `…_CREATE` | "Nichts angelegt." | `helpers/switch-as` |

A route says so with `@HandedOn()` (`common/api/handed-on.decorator.ts`); a new one goes into the list in
`save-places.spec.ts`. The check is `common/api/same-entry.interceptor.ts`, for every route with an `:entityId`;
without the header nothing is asked. The value is compared, never used. Requests about several plain entities
(`entities/move`, `entities/bulk`) carry `registryIds` in the body instead and leave out only those handed on
(`same-entries.service.ts`). Not covered: YAML without `id` (HA has no such ID), and trying out a scene
(`preview`, `restore`), where putting the devices back must never be refused.

Errors every route can send: an unexpected one is `500 INTERNAL_ERROR` (logged, no details). When
Home Assistant gives no answer within 15 s (`HA_REQUEST_TIMEOUT_MS`, WebSocket or REST) the answer
is `504 HA_TIMEOUT` instead ("Home Assistant antwortet nicht rechtzeitig …", a warning in the log):
HA may still have done it, so the text says to reload and look (`HaTimeoutError` in `ha/`, mapped
in `common/api/api-exception.filter.ts`). When HA cannot be reached or hangs up before answering
(HA restarts: the WebSocket closes with commands open, a REST request is refused or dropped, or the
Supervisor's proxy answers 502/503) the answer is `503` with one of two messages (a warning in the
log; `HaUnreachableError`; 0.17.3, Fund 85 c, before `500 INTERNAL_ERROR`), chosen by the route:

- `HA_UNREACHABLE_SAVING` under a **save place**, a route marked `@SavePlace()`
  (`common/api/save-place.decorator.ts`): "Home Assistant war kurz nicht erreichbar. Vielleicht ist
  schon ein Teil gespeichert. Bitte noch einmal speichern." (wording by the owner 22.12., Session 144
  Punkt 5). A save place is where what the user typed waits in the page (editor, form, dialog, name
  field) and a button named "Speichern", "In HA speichern" or "Anlegen" sends it again. It does not say
  "nothing saved": a request sent before the drop may have been done, and a save of several steps
  (config, then name; a blueprint, then the automations on it) its first ones. It does not say "reload"
  either: unsaved edits do not live through a reload of the page. After it every save place keeps what
  the user entered (unsaved, footer and dot stay), so saving again sends the same.
- `HA_UNREACHABLE` everywhere else (start, delete, on/off, moving, "Angleichen", "ID ändern",
  bringing back, every read): "Home Assistant war kurz nicht erreichbar. Bitte noch einmal versuchen."
  (wording confirmed by the owner 22.12. 20:51, Session 146 point 4).

**HA still starting** (0.17.3) counts as not reachable too. While it starts, HA takes the connection
already but answers the commands of integrations that load late (`automation/config`,
`script/config`, traces, blueprints) with "Unknown command"; opening a flow in those seconds was a
`500 INTERNAL_ERROR` and an error in the app's log. For that one error code the connection asks HA's
`get_config` once (`ha/ha-starting.ts`): a `state` other than `RUNNING` makes it
`HaUnreachableError`, so the same `503` with the route's message. A started HA that does not know a
command (an old HA, an integration not set up), an answer without a `state` and a question HA does
not answer in time keep the command's own error.

`SavePlaceInterceptor` marks the error under a marked route, the filter picks the message. One route
is shared by several places: `PATCH entries/:entityId` (the form under "Eigenschaften" and the name
fields, but also "Deaktivieren", "Bereich zuweisen", "Label zuweisen"). `@SavePlace({ onlyWith:
["name", "icon"] })` makes it a save place only when the body names a name or an icon; a body with
only `isDisabled`, `areaId`, `labelIds`, `isHidden` or `aliases` answers `HA_UNREACHABLE` ("… Bitte
noch einmal versuchen."). A form that changed only area or labels says "versuchen" too: the
content cannot tell it from the click (0.17.3, Session 209). Every
write route is listed with its choice in `common/api/save-places.spec.ts`; a new route fails that
test until it is put there (recipe: [recipes.md](recipes.md#new-backend-endpoint)). When HA's answer is larger than the app reads (64 MB; 8 MB
for one automation, script or blueprint, [architecture.md](architecture.md#backend-modules)) it is
`502 HA_ANSWER_TOO_LARGE` with `params.maxMb` ("Die Antwort von Home Assistant ist zu groß (über
{maxMb} MB). HomeAce öffnet diesen Ablauf deshalb nicht; bearbeite ihn direkt in Home Assistant.", a
warning in the log; `HaAnswerTooLargeError`). That ID is only for the 8 MB limit, i.e. opening an
automation or script; every other answer over its limit is `502 HA_ANSWER_TOO_LARGE_GENERAL` with
`params.maxMb` ("Die Antwort von Home Assistant ist zu groß (über {maxMb} MB). HomeAce hat sie nicht
gelesen."). Nothing of the answer was parsed. The flow tab shows
this text in place of "Der Ablauf konnte nicht geladen werden."; reading an installed blueprint
refuses it as `limit` instead.

In demo mode every route that adds something to the invented home (entries, helpers, scenes, folders,
areas, labels, group dialogs, favorites, notes, blueprints …) can answer `409 DEMO_LIMIT_REACHED` ("In
der Demo ist hier Schluss …", a warning in the log once per kind) once the home is full, or when a saved
automation, script, scene or blueprint or the overlay grows past its size (`DEMO_LIMITS` in
`demo/demo.constants.ts`, `DemoLimitError`, checked in `demo/fake-ha/limits.ts` and the demo's
memory overlay). Nothing is changed then. The real app never sends it.

Nothing reaches HA with a text that holds half a character pair (a lone surrogate, in a value or a
key): `HaConnectionService` and `HaRestService` check every payload before sending and answer
`400 VALIDATION_FAILED` with the field (`fields: [{ field: "icon", message: "INVALID_VALUE" }]`),
since HA would refuse the body, and on the WebSocket drop the whole connection
(`common/utils/half-character.ts`; the demo's stand-ins check the same).

In HomeAce's own container (`HOMEACE_URL` set, [features/docker-login.md](features/docker-login.md))
every route except `/api/auth/*` needs a session (cookie `homeace_session_<mark of HOMEACE_URL>` and header
`x-homeace-session`): without one the answer is `401 AUTH_REQUIRED` ("Bitte melde dich mit Home
Assistant an."), and while a due recheck cannot reach HA `503 AUTH_HA_UNREACHABLE` ("Home Assistant
ist gerade nicht erreichbar, um deine Anmeldung zu bestätigen. …"). Before any of that, a request
under another host name than `HOMEACE_URL`'s, or a change (not GET/HEAD/OPTIONS) from another page,
gets `403` with a plain text, not the envelope (`auth/own-address-guard.ts`). Inside HA (ingress) none
of these is ever sent.

Inside HA every route needs a Home Assistant administrator
([architecture.md](architecture.md#administrators-only)): anybody else gets `403 ADMIN_ONLY` ("HomeAce
Studio ist nur für Administratoren von Home Assistant."), and while HA does not say who is one
`503 ADMIN_CHECK_WAITING` ("Home Assistant antwortet gerade nicht.").

Outside HA, after HA refused `HA_TOKEN` (WebSocket `auth_invalid` or REST 401), every route that needs
HA answers `503 HA_TOKEN_REFUSED` until HomeAce restarts, without asking HA ("Home Assistant hat den
Zugangsschlüssel von HomeAce (HA_TOKEN) abgelehnt. …", `ha/ha-token-gate.ts`), so HA does not ban
HomeAce's address.

Every request body has 100 KB at most (`API_BODY_LIMIT` in `main.ts`); beyond it the answer is
`413 PAYLOAD_TOO_LARGE`. Client errors of the body parsers keep their status and are not logged as
errors (`api-exception.filter.ts`).

Every `:entityId` in a path (and `GET /api/scenes/device/:deviceId`, which names an entity) goes through
`EntityIdPipe` (`common/pipes/entity-id.pipe.ts`, 0.18.0): anything HA could not have is
`400 ENTITY_ID_MALFORMED` ("Die Adresse nennt keine Entity-ID, die Home Assistant haben kann …"), which
repeats no value, and never reaches a service, a file name or HA. The rule is core `isPossibleEntityId`:
lowercase letters, digits and `_` on both sides of one dot, at most 255 characters (HA's
`MAX_LENGTH_STATE_ENTITY_ID`). It is wider than
`ENTITY_ID` on purpose, since HA lets a domain start with a digit: a real ID is never refused. A unit
test (`entity-id.pipe.spec.ts`) reads every `@Param(…)` and every `:name` in a route path of every
controller (0.18.0, Session 255): an `entityId` (and the scene `deviceId`) must go through the pipe, as a
class, as `new EntityIdPipe()` or among several pipes; every other path parameter (`:areaId`,
`:labelId`, `:planId` …) must be listed there with what checks it instead, and `@Param()` without a name
is refused. A new route without the pipe or with an ID under a new name fails the test.

Entity IDs in a request **body** follow the same rule with `@IsPossibleEntityId()`
(`common/pipes/is-possible-entity-id.ts`): `POST /api/entity-sorting/moves` and `/undo`,
`POST /api/scenes/:entityId/restore`, `POST /api/blueprints/flows/running` and `stayOn` of
`PUT /api/blueprints/own`; anything else is `400 VALIDATION_FAILED` with the field. Text from outside in
a log line (folder names, an AI plan's title and client, an entity ID of a failed move) is quoted with
`logText` (`common/utils/log-text.ts`), so a line break cannot start a line of its own; C1 control
characters (U+0085, U+009B …) and U+2028/U+2029, which JSON leaves raw, become escapes too. Error texts
(HA's answers carry what HA was given) go through the same mask with `logError` (up to 1,000
characters); a server error is logged that way with its code places (`stackFrames`), never its raw
message (0.18.0, Session 258). A unit test (`common/utils/log-guard.spec.ts`) turns red for a logger call
with a raw error text (`String(error)`, `${error}`, `error.message`, also of `askError` or `saveErr`, and
through a name that holds one: `const why = String(error)` logged as `${why}`); errors whose whole text
is HomeAce's own are listed there. Header values the Docker login refuses and the short user IDs of its log lines go
through `logText` too.

**Names for HA** follow one rule everywhere (0.18.0, Session 258): a name or folder path that goes into
HA's files or registry has no control character (a tab, a line break, an escape) and no half of a
character pair (core `entries/plainName.ts`, `@IsPlainName()` in `common/pipes/is-plain-name.ts`), else
`400 ENTRY_NAME_CHARACTERS` ("Der Name enthält ein Steuerzeichen …") before anything is written; a
folder that is there already and has one is named (`400 ENTRY_FOLDER_CHARACTERS`). Where:
`name` and `categoryPath` of `POST /api/flows`, `POST /api/scenes`, `POST /api/blueprints/flows`,
`POST /api/battery/notify`, `POST /api/helpers`, `/helpers/groups`, `/helpers/templates`;
`categoryPath` of `POST /api/helpers/switch-as`; `name` of `POST /api/entries/:entityId/duplicate`,
`POST`/`PATCH /api/areas`, `POST`/`PATCH /api/labels`, `PATCH /api/entries/:entityId` and
`PATCH /api/entities/:entityId`; folder paths of `POST /api/folders`
(`path`), `POST /api/categories/rename` and the clean-up (`to`), and every move into a folder
(`categoryPath` of `POST /api/entries/:entityId/move`, `/api/entities/:entityId/move`,
`/api/entities/move` and `/api/entity-sorting/moves`). Left open on purpose: a folder's old name
(`from` of the rename and the clean-up), so one with a tab from HA can be renamed away; `null` (no
folder). The forms send a name only when it changed (entries, entities, areas, labels), so an old name
from HA with a tab never blocks another field. Aliases go as a whole list: only the ones HA does not
have yet need a plain name, checked in the service against HA's list read fresh, never the request's
(`requireNewNamesPlain`, like the labels' way A), so an old alias with a tab stays and never blocks
adding another. `PUT /api/editor/flows/:entityId` checks the flow's `alias` the same way: only a name
that differs from the one in HA's file and in what HA runs (compared on the server, not with `base`).
Names HomeAce suggests from an old HA name get a space for each run of control characters (core
`plainNameOf`): the copy's name of "Duplizieren" and the clean-up's targets; the clean-up prefers a
plain name as the target of a merge, and a line whose target still has one says so
(`cleanup.targetCharacters`) and is not sent. The folder dialogs and the area dialog say it before the
click (`common.nameCharacters`; `common.parentNameCharacters` when only the parent folder has one,
which is renamed first); the other name fields have no check before the click, the answer names
it. A unit test (`is-plain-name.spec.ts`) turns red for a new name or path field of a DTO (`name`,
`categoryPath`, `aliases`, `alias`, `title`, `label`, `newName`, `to`, `from`, `path`, `parent`,
`target` …) without the rule unless it is listed there with why (an old name to find, blueprint file
paths, HomeAce's own storage, the aliases checked in the service). The MCP plan's folder paths (`to`)
are checked per proposal (`ai-plan-rules.ts`), so the plan names the one that is wrong.

## GET /api/entries

All automations, scripts, scenes and helpers, sorted by name (case-insensitive).

```json
{
  "message": "OK",
  "error": false,
  "data": [
    {
      "entityId": "automation.terrasse_licht_bei_bewegung",
      "kind": "automation",
      "domain": "automation",
      "name": "Terrasse Licht bei Bewegung",
      "icon": "mdi:lightbulb-on",
      "categoryId": "01JD3…",
      "categoryPath": "Haus/Terrasse",
      "labels": [{ "labelId": "licht", "name": "Licht", "color": "amber" }],
      "area": { "areaId": "terrasse", "name": "Terrasse" },
      "state": "on",
      "isDisabled": false,
      "isHidden": false,
      "isInRegistry": true,
      "registryId": "0f3c…"
    }
  ]
}
```

- `kind`: `automation` | `script` | `scene` | `helper`.
- Helpers are the HA-managed domains (`input_*`, `counter`, `timer`, `schedule`) plus entities of config entries
  of type `helper` (template, group, utility_meter, …), so `domain` can be e.g. `sensor` or `light`.
- `icon`: the user's icon, else the icon from the state; `null` means "default icon of the kind".
- `categoryPath` is the category name from the scope that fits the kind (`helpers` for helpers); `null` when not
  categorized. Labels HA no longer knows are left out.
- `state` is `null` for disabled entities (HA has no state for them).
- `statePlaces`: where HA's words for its states are, as for `GET /api/entities`.
- `isStateHidden: true` (0.18, also in `GET /api/entities` and the live message `states`): the value of a
  password helper, `state` is `""` then ([features/helpers.md](features/helpers.md#password-helpers)). Here with
  `stateChangedAt`, so the tab "Wert" knows when to read again. Left out for everything else.
- While HA starts: `isHaStarting: true` beside `data` (above).
- `isInRegistry: false`: the entity exists only as state (YAML without `unique_id`); it cannot have a category,
  labels or an area.
- `haPage`: HA's own page of the entry, the way HA links to it: `/config/automation/edit/<id>`,
  `/config/script/edit/<key>`, `/config/scene/edit/<id>`, or `/config/<kind>/show/<entity_id>` for an
  automation or script without an id (YAML), which HA can only show. `null` where HA has none: helpers
  and scenes of integrations. See `backend/src/entries/ha-page.ts`.
- `isGroupHelper: true`: a group helper made in HA's UI (config entry of `group`); its settings are under
  `GET/PUT /api/helpers/:id/group`. Missing for everything else, YAML groups too.
- `switchAs: { switchId, invert }`: a "Schalter als …" helper (`switch_as_x`) and the switch it shows
  ([below](#schalter-als-post-apihelpersswitch-as)). Missing for everything else.
- `isFavorite`, `note`: own extras from the overlay (not in HA).

## PATCH /api/entries/:entityId

Changes what HA keeps in its entity registry. Every field is optional; missing ones stay.

```json
{ "name": "Licht Terrasse", "icon": "mdi:lightbulb", "areaId": "terrasse", "labelIds": ["licht"],
  "aliases": ["Licht draußen"], "isHidden": false, "isDisabled": false }
```

- A blank `name` or `icon` goes back to the default of the integration (sent to HA as `null`).
- A new `name` goes into the entry's own config too, before the registry (0.17.3, Fund 104;
  `entries/names/name-in-file.service.ts`): `alias` of an automation or script in automations.yaml /
  scripts.yaml, `name` of a scene in scenes.yaml (both: the state before stays a closed version, the
  new name is the next one, `versions/version-before.ts`) and of a stored helper (no versions). HA
  reloads it like after any save there. Left as it is: flows and scenes from other YAML files, a flow
  with a number HomeAce could only save rounded, config-entry helpers (group, template,
  "Schalter als …": HA keeps no other name for them). A blank name leaves the config alone. Refused
  there, nothing is changed. A name with a control character (a tab, a line break, an escape) or half a
  character pair is refused before anything is written: `400 ENTRY_NAME_CHARACTERS` ("Der Name enthält
  ein Steuerzeichen …", `IsPlainName` in `common/pipes/is-plain-name.ts`, 0.18.0).
- `isDisabled: false` on an automation or script that was disabled sets it up at once (0.17.3,
  Fund 112): HA does that only when it reloads, until then the entity is "unavailable" and
  `automation/config` / `script/config` do not know it. After the registry write HomeAce calls
  `automation.reload` with the `id` of this automation (HA sets up only that one; all of them when HA
  refuses the field) or `script.reload` (scripts know no narrower way) and asks up to 5 s whether HA
  hands out its config (`editor/flow-set-up.ts`). The answer then carries `flowSetUp`: `"done"`,
  `"doneAll"` when HA refused the one automation and all automations were reloaded (that also takes
  over what was changed in `automations.yaml` by hand, so the toast says it and the log warns), or
  `"pending"` when HA did not reload, has not set it up, or failed already at the first question
  (registry or "is it set up?": nobody knows then, so it is not "nothing to do"; the entry stays
  enabled, nothing is taken back, the toast says what to do). Nothing of this depends on on / off or any live state: it follows
  the registry (`disabled_by` before the write). Measured on HA 2026.12.3 (Session 149): no reload
  ends a run of another automation or script; `script.reload` also takes over what was changed in
  scripts.yaml by hand since the last load, and a script changed that way ends its run.
  Several enabled in one request (`POST /api/entities/bulk`) are set up together after all registry
  writes (`FlowSetUp.afterEnabledMany`, 0.17.3): `script.reload` once for all scripts, each automation
  by its `id` (all at once, `"doneAll"`, when HA refuses the field), and HomeAce asks for all of them
  in one wait of 5 s in total, not 5 s each; a kind HA refuses to reload is `"pending"` without
  waiting. Before, 15 scripts were 15 times `script.reload` and up to 75 s of waiting.
- `aliases` (up to 20) replace the list; they are trimmed, blanks dropped, each name kept once
  (ignoring case).
- `isHidden` / `isDisabled` set `hidden_by` / `disabled_by` to `user` or back to `null`. HA does not load
  a disabled entity, so it has no state until it is enabled again.
- `areaId` (`null` for none) and `labelIds` follow the rules of plain entities (0.18.0): an ID of HA's
  registry (`REGISTRY_ID` in `entities/dto/entity.dto.ts`, lowercase words or a ULID, at most 128
  characters), else `400 VALIDATION_FAILED`. HA writes label IDs without checking them. At most 50
  labels per entry (`LABELS_MAX`, core `labels/limits.ts`), or not more than it has in HA now (read from
  HA, never from the request): one that got 60 in HA can lose labels here but never gain one (owner
  27.12.2026). Else `400 TOO_MANY_LABELS` with `params.max` ("Höchstens 50 Labels pro Eintrag."),
  checked before anything is written (`requireLabelsFit` in `labels/max-labels.ts`); the request itself
  carries at most 1,000 label IDs (`LABEL_LIST_REQUEST_MAX`). The label picker dims adding by the same
  rule and says it before the click (`useLabelLimit`): at 50 ticked, or in a form at as many as the
  entry has in HA (`labelCountInHa`), so one with 60 can lose two and take one back.
- `404 AREA_NOT_FOUND` for an area HA does not have (nothing is saved). An area of its own needs a name of
  its own in HA 2026.11 and newer: `400 ENTRY_AREA_NEEDS_NAME`, or `400 ENTRY_AREA_NEEDS_NAME_REST_SAVED`
  when the other changes went through without the refused one (a new area, or the name taken away while an
  area is set). Anything else HA refuses: `400 ENTRY_UPDATE_REFUSED` with HA's `reason`.

`GET /api/entries/:entityId/name-in-file` → `{ status, alias, reason }` (0.17.3, questions 4 and 5;
`entries/names/name-in-file.ts`, the one place that decides it): `differs` when the entry's own file says
another name (`alias`) and HomeAce may write it ("Angleichen"); `same`; `kept` when HA does not let HomeAce
write it, `reason` `outside` (a flow outside automations.yaml / scripts.yaml, `alias` = the one HA runs),
`number` (a flow with a number HomeAce could only save rounded) or `yaml` (a scene or helper from YAML:
nothing reads that file, so `alias` is the name HA loaded from it last, the registry's `original_name`,
or null when HA loaded none); `none` when the entry keeps no name of its own (config-entry helpers, scenes of
integrations) or none is written in its file. Read from the file, also for a flow disabled in HA; never
from on/off. A file is only ever behind the name the user gave the entry in HA's registry
(`EntryRepository.findNames`): without one the entry shows the name HA loaded from the file, and a
file that says another name was changed by hand and is the newer one, so the answer is `same` and
nothing is offered (the condition of the check-up card; Session 151, note B). `400 ENTRY_NOT_IN_REGISTRY` for YAML-only entities.

`POST /api/entries/align-names` (0.17.3, questions 4 and 4b; `entries/names/align-names.service.ts`):
"Angleichen" in the name field and on the check-up card, and "Alle angleichen". Body
`{ "items": [{ "entityId": "script.flur", "name": "Eingang aus", "alias": "Flur aus" }] }`: each row as
the page showed it, 1 to 25 rows (`ALIGN_NAMES_MAX` in `core/entries/alignNames.ts`, one number for both
sides; HA writes the whole file and reloads the entry for each, so one request stays well under a minute;
the page sends more in parts). Strings only, an entity ID
pattern, at most 1000 characters per name. Answers `ENTRY_NAMES_ALIGNED` with one row per entity
`{ entityId, result }`, in order, a repeated entity once:

- `written`: the entry's name (as HA has it now, never the one sent) is in its file; only the name
  changed there (`NameInFileService`, the writing of a rename). Flows and scenes: the state before was
  kept as a closed version first (also within 10 min after a save in HomeAce), the new name is the next.
- `same`: nothing differs any more. `kept`: HomeAce may not write that file (package, large number).
- `noVersion`: the state before could not be kept as a closed version (the version store cannot be
  written, the stored config cannot be read for it): nothing written, the row says so. Only flows and
  scenes; a helper keeps no versions and is written as before (its way back is the log line). Renaming
  (`PATCH /entries/:entityId`) writes also then. HA being away or too slow while the state before is
  read is no `noVersion`: that row is `failed` and the rows after it `notTried`, like at any lost HA.
- `changed`: nothing written, because the entry's name in the registry is not `name` any more (or it
  has none of its own), or its file does not say `alias` any more, or the entry is gone. Name and file
  are both read again right before each single write, not once per request.
- `failed`: HA refused this one (the next rows still run) or was lost; `notTried`: after a lost HA the rest
  is not tried.
- `later`: the time of this request was up (`ALIGN_PART_MS`, 20 s since it arrived): the row was not
  started, nothing of it was read or written, the page sends it again at the head of its next part. The
  first row of a request always runs and a row in work is finished, so every request gets at least one
  row further. Why: on a slow Home Assistant one row takes seconds (measured at a fifth of a core: a part
  of 25 over 60 s, the page stopped waiting while the server wrote on). The clock is a parameter of
  `AlignNamesService.align`; the unit test moves it, no real time is measured there.

The rows run one after the other, never two files at once; a flow on an own blueprint waits for its lock
like a rename (Fund 99). HA reloads each written entry: a run in progress ends. Every row that was not
written makes the check-up read that file again (`NameInFileService.checked$`), so the card never keeps
a row from memory that the server just found different. The log of the app names the old and the new
name of every written row on one line (`logText`): the way back for helpers, which keep no versions.

`GET /api/entries/:entityId/details` → `{ aliases }`: HA leaves aliases out of the registry list, so
they are read for the open entry only (`config/entity_registry/get`). Newer HA versions keep a `null` in the
aliases that stands for the entity's own name: it is never shown and is kept when the aliases are saved.
- Returns the updated entry with `ENTRY_UPDATED`. `400 ENTRY_NOT_IN_REGISTRY` for YAML-only entities.

## Entity ID: GET /api/entries/:entityId/references · POST /api/entries/:entityId/rename

`GET …/references` lists where the ID appears: automations and scripts (with how often, and
`isEditable` when they live in automations.yaml / scripts.yaml), and scenes and groups that have it as a
member. Flows HomeAce could not read (disabled in HA and in no file HA hands out, Fund 116, or HA did
not hand the file out this time, then with `isFailed: true`) are listed too, as
`{ count: 0, isEditable: false, isUnread: true }`: nobody knows whether they name the ID, the
dialog names them in one line below its rows ("Nicht gelesen: „A“, „B“. …", the hint of every list of
users, [features/dependencies.md](features/dependencies.md)), and a rename leaves them
out of `updated` and `skipped`. Groups are old ones (`group.…`), group helpers and groups from YAML
([features/dependencies.md](features/dependencies.md#groups)). Template helpers whose formulas name the ID are
`{ kind: "template", isEditable: false }` with how often (0.18.0), one HA did not hand out
`isUnread: true, isFailed: true`; group helpers are `isEditable: true`
(HomeAce Studio writes them, [features/helpers.md](features/helpers.md#group-helpers)), scenes and the
other groups `false`. An automation or script that names itself (a script that switches itself on
again with `script.turn_on`, an automation that switches itself off) is in the list too, by its own
ID (0.17.3, Session 149): HA follows no entity ID inside a config, so the old one would stay there.
`rename` writes it like any other flow, after the registry has the new ID, and names it by the new ID
in `updated` / `skipped`. A call by the script's key (`action: script.<key>`) is no entity ID and stays:

```json
[{ "entityId": "script.terrace_evening_mood", "name": "Terrace evening mood", "kind": "script",
   "count": 1, "isEditable": true }]
```

`POST …/rename` `{ "newEntityId": "input_number.patio_brightness", "withReferences": true }` changes the
ID in HA's registry (`new_entity_id`; HA moves history and statistics), carries favorite, note and
ignored check-up findings over, and with `withReferences` rewrites every editable flow that names it and
puts the new ID into every group helper in the old one's place (a group that cannot be saved right now
stays in `skipped`).
Answers `{ entityId, updated, skipped }` with `ENTRY_RENAMED`; `skipped` are places that still name the
old ID, each with a `reason`: `manual` (HomeAce does not write it: scene, YAML group, a flow outside
the two main files), `unticked` (`withReferences` false), `blueprint` (the place stands in the flow's
blueprint file, see below), `failed` (the write did not work) or `unreachable` (HA dropped away on the
way). `updated` counts only the places really replaced. `400 ENTRY_ID_INVALID` (another domain, not `[a-z0-9_]`), `409 ENTRY_ID_TAKEN`,
`409 ENTRY_ID_CIRCLE` (a group gets an ID that it, or a group in it, already names as a member; params
`name`, the group, and `entityId`), `400 ENTRY_NOT_IN_REGISTRY`.
`ENTRY_ID_INVALID`, `ENTRY_ID_TAKEN`, `ENTRY_ID_CIRCLE` and `ENTRY_HANDED_ON_CHANGE` are answered **before** HA is asked
to change anything, and the page relies on that: it takes these four, by name, as "the old ID is what it was"
(`renameService.isRefusedBeforeRename`); after any other failure it reads its lists to see whether HA
renamed ([ui/detail.md](ui/detail.md#when-the-open-entry-is-gone-0170)). A new refusal goes before the
registry change, and its name into that list.

- Only the whole ID is replaced: `light.terrace` does not touch `light.terrace_paths`. Templates count.
- Values of `action` / `service` stay as they are: `action: script.x` calls a script by its key in
  scripts.yaml, which does not change with the entity ID.
- **Flows disabled in HA count** (0.17.3, Fund 111; before, a real HA left them out without a word): HA
  does not set them up, but their files still name the ID. They are listed like any other flow (the count
  from what HA would run, see `snapshot.disabledConfigs`) and rewritten in their file.
- **How a flow is rewritten** (`rename/flow-reference-writer.ts`, the one way): inside the flow's write
  lock (`FlowWriteGate`, Fund 99) the stored config is read, the ID replaced and the whole config saved;
  HA checks it again when it takes it; then a version of HomeAce is kept. A flow whose write did not work
  (HA refused the config, it left its file meanwhile) goes to `skipped`, the others are still written;
  the registry rename has happened by then. A file that does not name the ID is not written at all.
- **HA dropping away on the way** no longer ends the call with `503` (0.17.3, Session 154, H1 of the
  counter-review): the registry has the new ID by then, so the call answers what it has. The flow it
  could not reach and every one after it are in `skipped` with `unreachable`, nothing more is tried.
  The same for a group helper (before, it stood under `failed`, as if HA had refused it).
- **A blueprint file that names the ID itself** (0.17.3, Session 154, Fund 1 of the counter-review; a
  fixed entity, or the default of an input the flow leaves alone): a flow made from a blueprint is
  counted in what HA runs, but only its own values are written. `rename/entity-references.ts` tells
  the two apart: with nothing in the own values the flow is `isEditable: false` with
  `blueprint: { path, name, count }` and goes to `skipped` (`reason: "blueprint"`), nothing is
  written; with places in both, `count` are the places its values give (HA fills the blueprint with
  the changed values, what still names the ID is the file's), it is written and answered in
  `updated` with that count and once more in `skipped` with the file's. Before, such a flow was
  listed as editable and answered as `updated` while its file stayed as it was. HomeAce writes no
  blueprint file for a rename; the dialog and the toast name the blueprint.

## POST /api/entries/:entityId/duplicate

`{ "name": "Terrace light on motion (Kopie)" }` copies an automation or script from automations.yaml /
scripts.yaml: the whole flow under a new id (automations) or key (scripts), then folder, labels and
area of the original (HA's own duplicate keeps only the flow). An automation copy is switched off, so
original and copy do not both react to the same triggers. Answers `{ entityId }` with
`ENTRY_DUPLICATED`; `400 FLOW_NOT_EDITABLE` / `FLOW_UNSUPPORTED` like the flow editor.

Scenes from scenes.yaml (0.16.3): a fresh config with a new id (the time, like HA's editor) and the
name, taking only `icon`, `entities` and `metadata` of the original, written through HA's config API;
then folder, labels and area. Nothing is switched: a scene acts only when it is activated. Scenes
outside scenes.yaml (packages, integrations): `400 SCENE_NOT_EDITABLE`, nothing is written.

Storage helpers (the 9 types of `POST /api/helpers`) are copied too: everything `<type>/list` has for
them except the id, with the new name, through `<type>/create`; then folder, labels and area. HA starts
the copy's value fresh. Group helpers are copied through HA's dialogs with kind and settings; members
HA does not have are left out, and the answer says how many: `{ entityId, leftOutMembers }`. Template
helpers of the kinds sensor and binary sensor are copied through HA's dialog with settings, device and
extra options. Other config-entry helpers and the other template kinds: `400 HELPER_NOT_EDITABLE`.

## PATCH /api/entries/:entityId/extras

`{ "isFavorite": true, "note": "…" }`, both optional; a blank or null note is removed. Overlay only.
Returns `null` with `ENTRY_EXTRAS_SAVED`.

## POST /api/entries/:entityId/run · /turn-on · /turn-off

Calls the matching HA service: run = `automation.trigger` (ignores conditions), `script.<key>`,
`scene.turn_on`, `input_button.press`; turn-on/off = `automation.*`, `input_boolean.*`; turn-off also
stops a running `script`. Returns `null` with `ENTRY_ACTION_DONE`;
`400 ENTRY_ACTION_UNSUPPORTED` (`params.entityId`, `params.action`) for other domains.

**Running an automation or script** (0.17.2, findings 70 and 71; `entries/runs/flow-runs.service.ts`)
answers as soon as HA has begun the run, however long it takes:

| What HA did | Answer |
|---|---|
| Began the run (also in the queue, also over before we looked) | `ENTRY_ACTION_DONE` |
| Refused it: it runs already and its mode takes no other one (`single`; `queued` and `parallel` at `max`) | `409 ENTRY_ALREADY_RUNNING` (`params.name`), at once on every HA from 2025.8 |
| Started nothing for another reason: it could not load the automation ("unavailable"), or the automation's own variables failed | `409 ENTRY_NOT_STARTED` (`params.name`); only HA's log has the reason |
| It failed before its first step (a script's own variables) | `400 ENTRY_UPDATE_REFUSED` with HA's `reason` |
| It was deleted meanwhile | `404 ENTRY_NOT_FOUND` |
| Neither an answer nor a start within 15 s | `504 HA_TIMEOUT` |

- **How it knows:** HA answers the call only when the run is over, and answers a refused start like a
  finished run. So the start itself counts: HA reports it on the same connection as `state_changed`
  with a new `last_triggered`, before the answer. A script's event carries the context of our call,
  an automation's has it as `parent_id`: that tells our run from one somebody else started in the same
  moment.
- **Right after the connection dropped** (0.17.3, Session 126 finding 3): the click connects again, and
  the connection subscribes again before it sends anything else, so the start is heard. Before, that
  waited for the timer (up to 5 s), and the answer was `504 HA_TIMEOUT` after 15 s although HA had
  started ([live-updates.md](features/live-updates.md#rules)). Test: `flow-runs.reconnect.spec.ts`.
- **"Refused" is said only when it is certain:** HA answered, none of the reported starts is ours, it had no
  room for another run (`mode`, `current`, `max`), and `last_triggered` is still the same when asked
  once more.
- **"Not started" (finding 75) is as certain:** HA answered, reported no start at all, and `last_triggered`
  is the same as right before the call. HA sets it for every run it accepts, even one without steps, before
  the first step (`Script.async_run`, read in 2025.8.0 and 2026.12.3). Everything else counts as done.
- **`script.<key>`, not `script.turn_on`:** before 2026.12.3 HA never answers `script.turn_on` for a
  refused run. The key is the registry's `unique_id`, so a renamed script works too.
- **The call nobody waits for:** the run goes on in HA, its late answer (or timeout) is dropped without a
  warning. An error after the start belongs to the run and shows in the run history.

## GET /api/areas · GET /api/floors · GET /api/labels · GET /api/tags

HA's areas `[{ areaId, name, icon }]` and labels `[{ labelId, name, icon, color }]`, sorted by name.
Floors `[{ floorId, name, icon }]` come in HA's order: by `level`, floors without a level last, then by
name. The flow editor uses floor and label names for targets (`target.floor_id`, `target.label_id`).
Tags `[{ tagId, name }]` (NFC, QR codes) are for triggers that wait for one; nothing else HA knows about a
tag (when and where it was scanned) leaves the backend. Without HA's integration "tag" the list is empty.

`GET /api/entities` lists every entity HA has, for the entity picker of the flow editor and the entities
in the list, sorted by name (while HA starts with `isHaStarting: true` beside `data`, see the top; an enabled entity
of the registry whose integration has not loaded yet is in it as `"unavailable"`):

```json
[{ "entityId": "sensor.front_door_battery", "name": "Front door sensor Battery", "shortName": "Battery",
   "domain": "sensor", "state": "91", "unit": "%", "options": null,
   "deviceId": "…", "deviceName": "Front door sensor", "areaId": "hallway", "areaName": "Hallway",
   "labels": [], "labelIds": [], "categoryPath": "Haus/Flur", "isInRegistry": true,
   "isHidden": false, "isDisabled": false }]
```

`?withDisabled=true` adds the disabled entities from the registry (HA has no state for them): `state` is
`""`, the name comes from the registry. Only the entities list asks for them, never the flow editor.

- `eventType` (event entities only): what the last event was (attribute `event_type`,
  "2_short_release"); their `state` is when it came. Cut at 100 characters, like the live
  updates. Left out before the first event (finding 11).
- `eventValues` (event entities only, 0.17.0, Fund 18): what the last event brought besides its kind,
  `{ "button": "up" }`. Every attribute that is neither `event_type`, `event_types` nor one of HA's own
  (`friendly_name`, `icon`, `device_class`, `entity_picture`, `supported_features`, `assumed_state`,
  `attribution`, `restored`) and opens nothing (the rule of `GET /api/entities/:entityId/attributes`);
  text values only, at most 10 keys (names up to 100 characters), a value over 255 characters drops
  them all (`lookups/event-values.ts`). Left out when there is none: then the entity sends no values (an
  IKEA SOMRIG through Zigbee2MQTT names only its kinds).

- `scriptKey` (scripts only): the key in scripts.yaml (registry `unique_id`). `action: script.<key>`
  runs the script and waits for it; the key stays when the entity ID is renamed.

- `shortName` is the name within its device ("Battery"), or the full name when it does not start with
  the device name.
- `areaId` / `areaName` are the entity's own area, otherwise its device's area (for a child device:
  its parent's), otherwise `null`. `deviceName` of a child device starts with the parent's name.
- `labels` are label names; `unit` is `unit_of_measurement` or `null`.
- `options` holds the possible states of select-like entities (input_select, select, enum sensors),
  climate devices and water heaters, otherwise `null`. `attributeValues` has what its attributes can be,
  where it lists that (`{ "fan_mode": ["auto", "high"] }`); left out otherwise.
- `limits` (`number` and `input_number` only, 0.18.0, Fund 88): `{ min, max, step }` from the attributes, each
  only when it is a finite number; left out when there is none (`lookups/value-limits.ts`). The value
  field of `number.set_value` names them.
- `statePlaces`: where HA's words for its states are (keys of `states` in the catalog), in the order HA
  looks: `["hue.binary_sensor.contact", "binary_sensor.door"]`. The words of its domain ("binary_sensor")
  come last and are not named; left out when there are no others.
- `categoryPath` is the entity's folder: a category in HomeAce Studio's own scope `homeace_entities`
  (see [features/folders.md](features/folders.md)), else `null`. `isInRegistry` is `false` for entities
  without a registry entry; they cannot be put into a folder.
- `registryId`: HA's own ID of the registry entry (32 hex characters), left out without one. Newer
  device blocks name their entity by it; a recipe's flow uses it to name them like an automation does.
- `memberClasses` (groups only, 0.17.3): the device classes of the members HA runs, for blueprint
  filters, e.g. `["motion"]` or `["motion", null]`: without doubles, through groups inside it (one with
  a class of its own counts with that class), `null` in the list for a member without a class, `[]` when
  no member is left. `null` instead of a list while HA shows no members (the group is unavailable or
  disabled, or a group inside it is unavailable; a disabled group inside is left out like any member
  HA does not run). Left out for everything that is no group (helpers, groups from YAML and old
  `group.…` have it; a group from YAML without a registry entry has it only while HA lists its
  members, not while it is unavailable). A group without a `deviceClass` of its own fits a filter by
  class when the list is not empty and every entry is one of the classes asked for
  ([features/blueprints.md](features/blueprints.md), "Groups fit by their members").

`GET /api/devices` lists every device for the device field of a blueprint form, sorted by name:
`[{ deviceId, name, manufacturer, model, modelId, integrations, areaId, areaName }]`. `integrations`
are the integrations of its entities (registry `platform`) and of their config entries, not the
device's own `config_entries`. Entities carry their integration as `integration` (registry
`platform`, `null` without a registry entry).

## GET /api/entities/attributes?ids=climate.bath,light.hall

The names of the attributes these entities have right now (`{ "climate.bath": ["hvac_action", …] }`), for
choosing one in the flow editor. Read from the first event of HA's `subscribe_entities`, so one command
for all; at most 20 entities. What is no entity ID is skipped (HA would refuse the whole command), entities
HA does not have are missing in the answer, and without any ID it is empty.

## GET /api/entities/:entityId/attributes

What a formula can read of one entity besides its state (0.18, Fund 160), for the choice beside the
entity in the formula window (`lookups/attributes.controller.ts`, `attribute-values.ts`). Read only: one
`subscribe_entities` for this entity.

```json
{ "entityId": "schedule.light_plan",
  "attributes": [{ "name": "next_event", "value": "2026-12-31T03:00:00+01:00" },
                 { "name": "mode", "value": null }] }
```

- Texts, numbers and yes/no, in HA's order; lists and objects are left out. `value: null`: the
  attribute has no value right now (the brightness of a light that is off). A light's colours are lists
  while it is on, so they are left out then too.
- A schedule's extras are attributes only while their block runs. For a schedule HA's own action
  `schedule.get_schedule` (with its answer, read only, also for one from YAML) names the extras of all
  blocks; the others come with `value: null`. If HA cannot answer it, only what is there now is named.
- What opens a camera, a picture or an account never leaves the backend (core `attributes/secretAttributes.ts`): names
  that hold `token`, `secret`, `password`, `credential`, `api_key` and the like in any spelling, short
  words on their own (`pin`, `pwd`, `psk`, `otp`, `passcode`, `webhook_id`, `session_id`, `cookie`,
  `bearer`, `jwt`), `entity_picture*`, a picture's address or its data (`data:image/…`), and any text
  that is an address with a key or a login in it (`?token=…`, `?code=…`, `//user:password@`). Such an
  attribute is left out whole. Harmless look-alikes stay (`total_tokens`, `token_expires`,
  `password_strength`, `picture_mode`, a title "Song?token=love", yes/no); in doubt it is left out. The
  first 2000 characters are looked at, more than is ever passed on. The values of events follow the same
  rule (`eventValues` above).
- Names up to 100 characters, at most 200; a text over 255 characters is cut with "…" (it is only shown).
- The state itself is not in the answer.
- `400 ENTITY_ID_MALFORMED`; `404 ENTITY_NOT_FOUND` (`params.entityId`) when HA does not have it.

## GET /api/entities/:entityId/event-values

What an event entity sent in the last 10 days, by kind of event (0.17.0, Fund 18), for the flow
editor's choice "Nur bei button ist up". Read only: one `subscribe_entities` for this entity, then HA's
`history/history_during_period` for it alone (`minimal_response: false`, `no_attributes: false`,
`significant_changes_only: false`, no start state).

```json
{ "entityId": "event.living_room_dimmer_action", "days": 10, "isTrimmed": false,
  "types": [{ "eventType": "press_release", "keys": ["button"],
              "values": [{ "button": "on" }, { "button": "up" }], "count": 12 }] }
```

- Only the newest 500 events count (`isTrimmed` when there were more); rows without an event
  (`unavailable`, `unknown`), without a kind or with a kind over 100 characters are left out.
- Values by the rule of `eventValues` above, built into fresh objects; an event with a value over 255
  characters is left out. Each set once per kind, the most frequent first, then the newest; at most
  50 per kind and 100 kinds. `keys` in the order first seen; a kind without values has `keys: []`.
- `400 VALIDATION_FAILED` (field `entityId`) for anything that is no `event.*` entity ID;
  `404 ENTITY_NOT_FOUND` (`params.entityId`) when HA does not have it. HA is asked nothing else then.
- The demo keeps a made-up history for its two remotes (`demo/demo-event-devices.ts`,
  `fake-ha/history.ts`).

## GET /api/icon-packs/resources

The dashboard resources that look like icon packs: scripts (`module`, `js`) whose file name contains
"icon", e.g. `["/local/community/custom-brand-icons/custom-brand-icons.js?v=3"]`. Read from HA's
`lovelace/resources`; an empty list when HA has no dashboards set up. The frontend loads these when HA
has not loaded them yet (see [features/icons.md](features/icons.md)); cards are never listed.

## POST /api/entities/:entityId/move

Puts a plain entity (light, sensor, …) into a folder, like `POST /api/entries/:entityId/move` does it for
entries: same body `{ "categoryPath": "Haus/Flur" }` (`null` takes it out), same rules for creating and
cleaning up owned categories, message `ENTRY_MOVED`. The category lives in the scope `homeace_entities`.

- Errors: `400 ENTRY_NOT_IN_REGISTRY` (`params.entityId`; also for an unknown entity),
  `400 CATEGORY_PATH_INVALID`, `400 VALIDATION_FAILED`.

## POST /api/entities/move

Several plain entities into one folder at once (0.17.0: a drop of ticked rows, or "Verschieben nach …"
for them). Same rules as the single move, but HA's entity registry and category list are read once per
request instead of once per entity. The frontend sends packets of 20, one after another, so the folder in
the navigation can count along.

- Body `{ "entityIds": ["sensor.a", "sensor.b"], "categoryPath": "Haus/Klima" }` (`null` takes them out
  of their folders). `entityIds`: 1 to 100 (`ENTITY_MOVE_MAX`), no duplicates, each an entity ID
  (`domain.object_id`, the same pattern as everywhere). `categoryPath`: text up to the usual length, or
  `null`. Optional `registryIds` (0.18): HA's own ID of each, in the same order, `""` for one without; one whose
  entity ID another entity has by now stays where it is (`handedOn`).
- The path is checked once before HA is touched. Every ID is asked of HA again on the way; nothing the
  client says about it is trusted.
- `data`: `[{ "entityId": "sensor.a", "status": "moved" }, …]`, one per ID, in order. `status`: `moved`,
  `unchanged` (it lay there already), `notInRegistry` (HA has no registry entry for it, so no folder),
  `handedOn`, `failed`. Message `ENTRY_MOVED`, also when some were not moved: the client names those itself.
- Errors: `400 VALIDATION_FAILED` (`fields`: `entityIds` for an empty list, more than 100, a duplicate
  or a malformed ID; `categoryPath`), `400 CATEGORY_PATH_INVALID` (a path with an empty level).

## Entities: GET /api/entities/:entityId/properties · PATCH · POST bulk

Properties of a plain entity (light, sensor …) as HA's entity settings have them (0.16). Not offered to
the AI assistant. The registry field `options` never leaves the backend as a whole: it can hold the code
of a lock or an alarm panel.

- `GET /api/entities/:entityId/properties` → `{ entityId, registryId?, domain, isInRegistry, name,
  originalName, displayName, icon, originalIcon, deviceId, deviceName, deviceAreaId,
  deviceEntityCount, areaId, hasOwnName, labelIds, aliases, isHidden, hiddenBy, isDisabled, disabledBy,
  canEnable, display, isFavorite, note }`. `display` is `{ deviceClass, isDeviceClassChanged, deviceClassChoices, unit,
  unitChoices, precision, suggestedPrecision, canSetPrecision }`. `hiddenBy` / `disabledBy`: `user`,
  `integration`, `device`, `config_entry`, `other` or `null`. `hasOwnName` is an estimate (HA's answer
  decides); `deviceEntityCount` counts the entities of the device that follow its area.
- `PATCH /api/entities/:entityId` with any of `{ name, icon, areaId, labelIds, aliases, isHidden,
  isDisabled, deviceClass }` (`null` goes back to HA's) → `{ properties, reloadDelay, requiresRestart,
  flowSetUp }`, message `ENTRY_UPDATED`. `flowSetUp` is `"done"` / `"doneAll"` / `"pending"` after an
  automation or script was enabled here (the same set-up as `PATCH /api/entries/:entityId`,
  `entities/entity-enabling.ts`), else `null`; a result of `POST /api/entities/bulk` carries it the same
  way. Labels follow the rule of `PATCH /api/entries/:entityId`: at most 50 per entity, or not more than
  it has in HA now, else `400 TOO_MANY_LABELS` with `params.max`. The bulk change checks the list each
  entity would have after `addLabelIds` / `removeLabelIds` on its own: a full one gets that result,
  the others are changed. A new flow from a blueprint takes at most 50. `deviceClass` only from
  `deviceClassChoices` (HA's groups: a door can become a
  window, not a smoke detector). A new entity ID goes through `POST /api/entries/:entityId/rename`.
- `PATCH /api/entities/:entityId/display` with `{ unit, precision }`: the unit only from `unitChoices`
  (sensors and numbers with a device class, HA's `*/device_class_convertible_units`; HA 2025.8 has no
  list for numbers), decimal places 0–6 for sensors where `canSetPrecision`. The options of the entity's
  own domain are read, changed and written back whole.
- `PATCH /api/entities/:entityId/extras` with `{ isFavorite, note }` (any entity HA knows, also without a
  registry entry), message `ENTRY_EXTRAS_SAVED`. `GET /api/entities/extras` → `{ favorites, notes }`.
- `POST /api/entities/:entityId/device-area` with `{ "areaId": "kitchen" }` (`null` takes it out): writes
  only `area_id` of the entity's device, so every entity of it without an area of its own follows →
  `{ deviceId, deviceName, followingEntityIds }`, message `ENTITY_DEVICE_AREA_SAVED`. Only on purpose
  (the user confirms it), never as a side effect of the entity's own area.
- `POST /api/entities/bulk` with `{ entityIds (1–200), changes: { areaId, useDeviceArea, addLabelIds,
  removeLabelIds, icon, isHidden, isDisabled, deviceClass, isFavorite, note } }` → one
  `{ entityId, isOk, message?, params? }` per entity, message `ENTITIES_BULK_DONE`. One entity after the
  other; a refusal does not stop the rest. Area and labels are checked once before the first entity
  (an unknown one refuses the whole request). Labels are added or taken away, never replaced. With
  `useDeviceArea`, an entity without a name of its own moves its device (once per device) and gives up
  its own area. Optional `registryIds` as for `entities/move`; one handed on is left as it is, with
  `ENTRY_HANDED_ON_CHANGE` in its result.
- Errors: `404 ENTITY_NOT_FOUND`, `404 AREA_NOT_FOUND`, `404 LABEL_NOT_FOUND`,
  `400 ENTRY_NOT_IN_REGISTRY`, `400 ENTRY_AREA_NEEDS_NAME` / `ENTRY_AREA_NEEDS_NAME_REST_SAVED` (HA
  2026.11 and newer: no area of its own without a name of its own; the rest of the call is saved),
  `400 ENTITY_ENABLE_BLOCKED_DEVICE` / `ENTITY_ENABLE_BLOCKED_INTEGRATION` (switched off with its device
  or integration), `400 ENTITY_ENABLE_NO_EFFECT` (HA answered ok, but it stays off),
  `400 ENTITY_DEVICE_CLASS_NOT_OFFERED`, `400 ENTITY_UNIT_NOT_OFFERED`,
  `400 ENTITY_PRECISION_NOT_OFFERED`, `400 ENTITY_NO_DEVICE`, `400 ENTITY_DEVICE_AREA_MISSING`,
  `400 VALIDATION_FAILED`.

## Labels: POST /api/labels · PATCH /api/labels/:labelId · DELETE /api/labels/:labelId

Creates, changes and deletes labels in HA's label registry (`config/label_registry/create · update ·
delete`). Bodies: `{ "name": "Holiday", "color": "indigo", "icon": "mdi:beach" }`; for PATCH every field
is optional, `null` clears colour or icon. Answers with the label `{ labelId, name, icon, color }`
(DELETE: null). Messages `LABEL_CREATED`, `LABEL_UPDATED`, `LABEL_DELETED`.

- Names are trimmed and unique ignoring case: `409 LABEL_NAME_TAKEN` (`params.name`), checked before HA is
  asked. An unknown label: `404 LABEL_NOT_FOUND`.
- `color` is one of HA's colour names (`indigo`, `light-blue` …) or a hex value; `icon` looks like
  `mdi:name`.
- Renaming keeps the `labelId`, so flows that target the label keep working. Deleting is done by HA: the
  label goes from every entity, device and area; flows that name it keep the id and then do less.

`GET /api/labels/:labelId/usage` says what deleting would touch, for the warning before it:

```json
{ "entries": 9, "entities": 3, "devices": 1, "areas": 0,
  "flowsAsTarget": [{ "entityId": "script.all_off", "name": "Everything off" }] }
```

`entries` are automations, scripts, scenes and helpers; `entities` the other registry entries.
`flowsAsTarget` are automations and scripts whose config names the label as `label_id` anywhere (also in
branches, also in a list), from the shared snapshot (`HomeSnapshotService`).

## Areas: POST /api/areas · PATCH /api/areas/:areaId · DELETE /api/areas/:areaId

Creates, changes and deletes areas in HA's area registry (`config/area_registry/create · update ·
delete`). Bodies: `{ "name": "Bedroom", "icon": "mdi:bed" }`; for PATCH both fields are optional and
`icon: null` removes the icon. Answers with the area `{ areaId, name, icon }` (DELETE: null).

- Names are trimmed and must be unique ignoring case: `409 AREA_NAME_TAKEN` (`params.name`). Checked
  before HA is asked, so the text comes from our catalog. An unknown area: `404 AREA_NOT_FOUND`.
- `icon` must look like `mdi:name`.
- Deleting is done by HA: devices and entities in the area lose it and stay.
- Giving an entry its own area stays `PATCH /api/entries/:entityId` with `areaId` (null takes it away).

## POST /api/entries/:entityId/move

Puts an entry into a folder. Written straight to HA's entity registry.

```json
{ "categoryPath": "Haus/Pool" }
```

- `categoryPath: null` takes the entry out of its category.
- The path is normalized (levels trimmed). If HA has no category with that name in the entry's scope, it is
  created and remembered as owned by HomeAce Studio (overlay). If the old category is now empty and owned,
  it is deleted. User-made categories are never deleted.
- Returns `null` with message `ENTRY_MOVED`.
- Errors: `404 ENTRY_NOT_FOUND` (`params.entityId`), `400 ENTRY_NOT_IN_REGISTRY`,
  `400 CATEGORY_PATH_INVALID` (`params.path`, a level is empty), `400 VALIDATION_FAILED`.

## POST /api/categories/rename

Renames a folder and everything below it, in all four scopes.

```json
{ "from": "Haus", "to": "Heim" }
```

- Returns `{ "renamedCount": 3 }` with message `CATEGORY_RENAMED`.
- All scopes are checked before anything changes. If a new name already exists in a scope, nothing is renamed:
  `409 CATEGORY_NAME_TAKEN` (`params.path`).
- `400 CATEGORY_MOVE_INTO_ITSELF` when `to` lies below `from` (e.g. `Haus` → `Haus/Neu`).
- Folders that are only a prefix (no HA category of their own) work too: their subcategories are renamed.

## Tidy-up assistant: /api/categories/cleanup

- `GET` → `{ proposals, ignoredCount }`. A proposal is either
  `{ key: "split:Office - Heating", kind: "split", from, to: "Office/Heating", isCertain, counts }`
  (a top-level name with a dash; `isCertain` is false for a dash without spaces, which may belong to
  the name) or `{ key: "merge:Routine|Routines", kind: "merge", names, to, counts }` (names that only
  differ by an ending; `to` is the one with most entries, on a tie the longer one). `counts` are entries
  per scope. Hidden proposals are left out.
- `POST /preview` `{ changes: [{ from, to }] }` → `{ steps: [{ scope, kind: "rename" | "merge", from, to,
  entryCount }] }`. Per scope, in order: a rename when `to` is free there, a merge (entries move, the emptied
  category is deleted) when `to` already exists or an earlier change produced it.
- `POST /apply` with the same body plans again from HA's current state and runs the steps →
  `{ categoryCount, stepCount }`, `CLEANUP_APPLIED`. Folder colors and empty folders move to the new path.
  `400 CATEGORY_PATH_INVALID` for an empty level, `400 CLEANUP_DUPLICATE` when a name is listed twice.
- `POST /ignore` `{ key }` hides a proposal (overlay `cleanupIgnored`, `CLEANUP_IGNORED`);
  `DELETE /ignore` shows all again (`CLEANUP_RESTORED`).

## Folders: GET /api/folders, POST /api/folders, DELETE /api/folders?path=…

Empty folders the user created in the tree. They live only in the overlay; HA has no empty categories and gets
the category when the first entry moves in (`POST /api/entries/:id/move`).

- `GET` returns `{ "saved": ["Haus/Pool"], "colors": { "Haus": "#e3a64e" } }`: saved empty folders (sorted)
  and own folder colors.
- `PUT /api/folders/color { "path": "Haus", "color": "#e3a64e" }` sets a color (`#rrggbb`); `color: null`
  removes it. Returns `null` with `FOLDER_COLOR_SAVED`. Colors move along when a folder is renamed.
- `POST { "path": "Haus/Pool" }` returns `{ "path": "Haus/Pool" }` (levels trimmed) with `FOLDER_CREATED`;
  `409 FOLDER_EXISTS`, `400 CATEGORY_PATH_INVALID`.
- `DELETE ?path=Haus%2FPool` (path in the query, because it contains "/") returns `null` with
  `FOLDER_DELETED`; `404 FOLDER_NOT_FOUND`. HA categories are never touched.
- Renaming a folder (`POST /api/categories/rename`) renames saved folders below it too.


`GET /api/folders` also has `order`: parent path (`""` for the top level) → its subfolders in the user's
order. `PUT /api/folders/order` `{ "parent": "Haus", "order": ["Haus/Terrasse", "Haus/Garten"] }` sets it
(`FOLDER_ORDER_SAVED`); an empty `order` goes back to A–Z; a path that is not a direct child gives
`400 CATEGORY_PATH_INVALID`. Only HomeAce Studio shows the order; HA keeps categories alphabetical.
Renames and the tidy-up move it along.

## POST /api/helpers

Creates a helper in HA and optionally sorts it into a folder.

```json
{
  "type": "input_number",
  "name": "Terrasse Helligkeit",
  "icon": "mdi:brightness-6",
  "categoryPath": "Haus/Terrasse",
  "settings": { "min": 10, "max": 100, "step": 5, "unitOfMeasurement": "%" }
}
```

- `type`: `input_boolean`, `input_button`, `input_number`, `input_text`, `input_select`, `input_datetime`,
  `counter`, `timer`, `schedule`.
- `settings` per type (camelCase; mapped to HA's names in `backend/src/helpers/helper-payload/`):
  - `input_number`: `min`, `max` (required, max > min), `step` (1), `mode` (`slider` | `box`), `unitOfMeasurement`
  - `input_text`: `min` (0), `max` (100, at most 255), `mode` (`text` | `password`), `pattern`
  - `input_select`: `options` (at least one, no blanks, no duplicates)
  - `input_datetime`: `hasDate`, `hasTime` (at least one true)
  - `counter`: `initial` (0), `step` (1), `minimum`, `maximum`, `restore` (true)
  - `timer`: `duration` (`HH:MM:SS`), `restore` (false)
  - `schedule` (0.17): `week` = HA's seven days `monday` … `sunday`, each a list of `{ from, to, data? }`
    (`HH:MM[:SS]`, `24:00:00` only as an end; `data`: extras, text ≤ 255, number or yes/no, keys
    `a-z0-9_` up to 50, not `next_event` / `editable` / `friendly_name` / `icon`). Checked strictly before HA
    ([features/schedules.md](features/schedules.md#rules)); a refusal is `400` with `SCHEDULE_SHAPE`,
    `SCHEDULE_TIME`, `SCHEDULE_OVERLAP`, `SCHEDULE_TOO_MANY` (`params.maxBlocks`, `params.maxData`) or
    `SCHEDULE_EXTRA_INVALID` (`params.key`), each with `params.day` / `params.index` where it applies.
- Returns `{ "entityId": "input_number.terrasse_helligkeit" }` with `HELPER_CREATED` (201).
- `400 HELPER_SETTINGS_INVALID` (`params.field`, the camelCase name) before anything is created in HA.
- `DELETE /api/helpers/:entityId` deletes a storage helper (the 9 types above) via `<type>/delete`, removes
  its favorite and note, and deletes its category if HomeAce Studio created it and it became empty. A
  group helper goes to its own delete ([below](#group-helpers-apihelpersgroups)), a "Schalter als …" helper
  too ([below](#schalter-als-post-apihelpersswitch-as)).
  `400 HELPER_NOT_DELETABLE` for template and other config-entry helpers; `404 ENTRY_NOT_FOUND`.
- HA registers the entity a moment after creating the helper; the backend looks it up a few times
  (10 × 200 ms) before sorting it into the folder.
- `GET /api/helpers/:entityId/settings` → `{ type, settings }`: a storage helper's settings as the form
  shows them (the camelCase names above; "" for unset optional fields), read with `<type>/list`. A
  schedule also gets `timeZone` (HA's `get_config` → `time_zone`), so "now" in the editor is HA's time.
- `PUT /api/helpers/:entityId/settings` `{ settings, base? }` saves them (`HELPER_SETTINGS_SAVED`) and answers
  like GET. HA's `<type>/update` replaces the stored helper, so the backend sends all of it: name, icon
  and every field the form does not show (e.g. an `initial` of a number) go along unchanged; an
  optional field left empty is removed. `400 HELPER_SETTINGS_INVALID` (`params.field`) like creating;
  `400 HELPER_NOT_EDITABLE` for config-entry helpers (group helpers have their own endpoint below).
  `base` (0.17.0, optional): the settings the edits started from, as GET returned them. When HA's differ
  (key order aside), `409 FLOW_CHANGED_IN_HA` (`params.entityId`) and nothing is written; saving again
  with HA's current settings as `base` overwrites on purpose. Without `base` the save overwrites. The same
  rule for groups, templates and scenes below (one message ID for all, see "Save guard" under flows).

### Value: /api/helpers/:entityId/value

Only `input_number`, `input_text`, `input_select`, `input_datetime`, `counter` and `timer` (0.18; what each
command does and what HA takes: [features/helpers.md → Value](features/helpers.md#value)).

- `GET` → what HA has right now, by `kind` (types in `core/helpers/helperValue.ts`):

  | `kind` | Fields beside `isAvailable: true` |
  | --- | --- |
  | `input_number` | `now`, `min`, `max`, `step`, `unit`, `initial` |
  | `input_text` | `now`, `min`, `max`, `pattern`, `isSecret` |
  | `input_select` | `now`, `options` |
  | `input_datetime` | `hasDate`, `hasTime`, `date` (`2026-12-29`), `time` (`07:30:00`) |
  | `counter` | `now`, `initial` (where `reset` goes), `step`, `min`, `max` |
  | `timer` | `now` (`idle`, `active`, `paused`), `duration` (`0:05:00`) |

  `now: null` (or `date`, `time`) = HA knows no value yet; it can be set. `{ kind, isAvailable: false }` = HA has
  none: disabled, not loaded.
- `POST` `{ "command": "set", "value": 21.5 }` sets it (`HELPER_VALUE_SET`, 200) and answers like GET, read
  again afterwards. `command`: `set`; counter also `increment`, `decrement`, `reset`; timer only `start`,
  `pause`, `cancel`, `finish`. `value`: number, text, option, `{ date?, time? }`; for `start` optional
  `"00:10:00"`; for the others none.
- Nothing was set with any of these:
  - `400 VALIDATION_FAILED`: a command there is not.
  - `400 ENTRY_ACTION_UNSUPPORTED` (`params.entityId`, `params.action`): another kind of entity, or a command of
    another kind. HA is not asked.
  - `400 HELPER_VALUE_INVALID`: `problems: [{ code, path: "value", params: { limit } }]`. `code` (core
    `HELPER_VALUE_PROBLEM`): `number`, `belowMin`, `aboveMax`, `offStep`, `text`, `tooShort`, `tooLong`, `option`,
    `date`, `time`, `dateParts`, `duration`, `unexpected`; `limit` where there is one.
  - `409 HELPER_VALUE_NOT_NOW`: the same shape with `atMin`, `atMax` (counter) or `timerState`.
  - `409 HELPER_VALUE_NOT_TAKEN`: a text with a pattern, and HA answered "ok" and kept the old one.
  - `409 HELPER_VALUE_REFUSED`: HA refused the call, or kept the old value for another reason.
  - `409 HELPER_VALUE_UNAVAILABLE`; `404 ENTRY_NOT_FOUND`; `409 ENTRY_HANDED_ON_CHANGE` like every write.
- No answer and no log line repeats the value.

## Group helpers: /api/helpers/groups

Through HA's own dialogs, with the checks of [features/helpers.md](features/helpers.md#group-helpers).
Only the entity ID and the settings come from the client.

- `GET /api/helpers/groups/kinds` → the kinds this HA offers that HomeAce Studio knows, in HA's order
  (`["binary_sensor", "button", …]`; HA 2025.8 has no `calendar` and `valve`).
- `GET /api/helpers/groups/sensor-types` → the types of a sensor group this HA's form offers that HomeAce
  Studio knows, in the form's order (`["last", "first_available", "max", …]`; HA 2025.8 has no
  `first_available`). Opens HA's dialog up to the sensor form and closes it again; `[]` without sensor groups.
- `POST /api/helpers/groups` creates one (`HELPER_CREATED`, 201):

  ```json
  {
    "kind": "light",
    "name": "Outdoor lights",
    "categoryPath": "House/Garden",
    "settings": { "members": ["light.terrace", "light.garden_paths"], "hideMembers": false, "all": false }
  }
  ```

  Returns `{ "entityId": "light.outdoor_lights" }`. A sensor group needs `settings.type` (`sum`, `mean` …,
  from HA's form).
- `GET /api/helpers/:entityId/group` → `{ kind, settings, missing }`: `settings` as above (sensor also
  `type`, `ignoreNonNumeric`), `missing` the members HA does not have (they stay until removed).
- `PUT /api/helpers/:entityId/group` `{ settings, showAgain?, base? }` saves (`HELPER_SETTINGS_SAVED`) and answers
  like GET. Settings left out keep what HA has; nothing changed saves nothing. `showAgain`: members taken
  out of a group with "hide members" on that should be seen again. `base` (0.17.0): GET's `settings` the
  edits started from; HA's differ → `409 FLOW_CHANGED_IN_HA`, nothing written (as for `/settings`).
- `DELETE /api/helpers/:entityId` deletes a group helper too (`HELPER_DELETED`).
- Errors (`400`, with `params`): `GROUP_KIND_UNKNOWN` (`kind`), `GROUP_MEMBER_KIND` / `GROUP_MEMBER_MISSING`
  (`member`), `GROUP_TOO_MANY_MEMBERS` (`max`), `GROUP_ONLY_IN_HA` (`field`, a field HA requires that
  HomeAce Studio does not know), `GROUP_REFUSED` (`field`, HA refused the form), `GROUP_CONTAINS_ITSELF`
  (`path`, e.g. "light.a → light.b → light.a"), `GROUP_UNCHECKABLE` (`group`, one on the way cannot be
  read), `HELPER_SETTINGS_INVALID` (`field`), `HELPER_NOT_EDITABLE` for anything but a group helper;
  `404 ENTRY_NOT_FOUND`. Bad shapes (unknown kind, "yes" for true, more than 500 members) are refused as
  `VALIDATION_FAILED`.

## Schalter als …: POST /api/helpers/switch-as

HA's helper `switch_as_x` through HA's own dialog, with the checks of
[features/helpers.md](features/helpers.md#schalter-als--switch_as_x).

- `POST /api/helpers/switch-as` creates one (`HELPER_CREATED`, 201):

  ```json
  { "switchId": "switch.power_strip_outlet_1", "kind": "cover", "invert": true, "categoryPath": "Garden" }
  ```

  `kind` is one of `light`, `cover`, `fan`, `lock`, `siren`, `valve`; `invert` is required, `true` only for
  `cover`, `lock`, `valve`; `categoryPath` is optional. Returns `{ "entityId": "cover.outlet_1" }`. HA hides
  the switch; references to it are not changed. When HA does not show the new entity in time, the
  helper is there without its folder and `entityId` is `null` (never a guessed ID: HA adds `_2`
  when the name is taken); the list fills by the live updates.
- `DELETE /api/helpers/:entityId` deletes it too (`HELPER_DELETED`); HA shows the switch again when it had
  hidden it.
- Errors (`400`, with `params`): `SWITCH_AS_NOT_A_SWITCH` (`entityId`: not in HA's registry or disabled),
  `SWITCH_AS_ALREADY` (`entityId`, `helper`), `SWITCH_AS_KIND_UNKNOWN` (`kind`, also when this HA does not
  offer it), `SWITCH_AS_NO_INVERT` (`kind`), `SWITCH_AS_REFUSED` (HA refused, nothing changed). Bad shapes
  (another domain, `"yes"` for true, a long ID) are refused as `VALIDATION_FAILED`.

## GET /api/events

Server-sent events (no envelope). After relevant changes in HA, a default message with
`{ "type": "changed", "ids": ["automation.x"], "isSwitchOnly": false }` (bursts are combined: one message 500 ms after
the last change); every 25 s a `ping` event as heartbeat for proxies. The UI reloads its entries on `changed`.

`ids` (0.18): the entities the burst touched, each once, a renamed one with its old and its new ID. `null` means
that anything may have changed: more than 50 entities, a category, label or area, the end of HA's start, the
connection to HA is back, or HomeAce itself changed something (an AI plan). Whoever cannot read `ids` takes it as
`null`.

`isSwitchOnly` (0.18): `true` only when every event of the burst did no more than switch, set or run something `ids`
names: turned on or off, a value set, a scene applied, a script started or ended. Settings, names and everything made from
them are as before. Anything else, and every message with `ids: null`, says `false`. Whoever finds the field missing or
odd takes it as `false` and reads everything ([features/live-updates.md](features/live-updates.md#rules)).

`{ "type": "run", "entityId": "automation.x" }` (0.17.0): a run of that automation or script started or
ended (HA changes only its attributes `current` / `last_triggered`), once 500 ms after the last change per
entity. The UI reloads only the run history of that entry, and only while it is open. `{ "type": "skipped" }`:
an event of HA was too large to read (see [features/live-updates.md](features/live-updates.md)).

`{ "type": "states", "states": [{ entityId, state, isStateHidden?, unit, deviceClass, eventType? }], "isTrimmed": false }`
(0.17.0): values of entities of any domain changed meanwhile, at most one batch every 2 s, only while a
stream is open and only when something changed; at most 300 (the ones changed last, `isTrimmed` when more
changed). Only short fixed attributes, texts cut (state 255, attributes 100 characters). The UI applies
them in place while the entity list or an entity's details are open.

Event entities carry two more fields (0.17.0, Fund 18): `eventValues` (what the last event brought
besides its kind, by the rule of `GET /api/entities`) and `events: [{ eventType, values }]`, every event
since the last batch, oldest first, at most 10 (a remote sends "press" and "press_release" within a
moment, and a batch keeps one value per entity). An entity dropping out or coming back is no event. The
UI keeps these events whatever is shown: the flow editor's value menu shows a new one at once.

`{ "type": "groups" }` (0.17.3): the members of a group or the device class of an entity may have changed
in HA (a change of the entity registry, a state that appears or goes, another attribute `entity_id` or
`device_class`; never a new value alone), once 500 ms after the last such event. The UI reads
`GET /api/entities` again for `memberClasses`, only while blueprint values are open, else when the next
ones are opened (see [features/live-updates.md](features/live-updates.md)).

Relevant are: registry changes (entities, categories, labels, areas) and real state changes of
automations, scripts, scenes and HA-managed helpers. Sensor and attribute-only changes are ignored
(they reach the UI only as `states`).

In HomeAce's own container (`HOMEACE_URL`) the stream needs both halves of a session like every request,
and it stays tied to it: logging out, the end of the session (no admin any more, 7 days after the login,
room made, a new login in the same browser) and a failed check every 5 minutes close it. The page opens
it again and then hears `401` or `503` ([features/docker-login.md](features/docker-login.md)).

## GET /api/editor/catalog?lang=de

All trigger, condition and action types HA describes, with translated names and fields:
`{ triggers: { "zone.entered": { name, description, fields: { for: { name, required, default, selector } },
target } }, conditions: {…}, actions: { "climate.set_temperature": {…} }, states, attributes, haVersion }`. Built from
`trigger_platforms/subscribe`, `condition_platforms/subscribe`, `get_services` and `frontend/get_translations`;
cached 10 minutes per language (`de`, `en`, `fr`, `es`, `ru`; others fall back to `de`). Classic triggers like `state` are not
in it; the UI has its own blocks for them.

`haVersion` is HA's version from `get_config` (`"2026.12.0"`; missing when HA does not say). The few words of
HA's own page that HomeAce keeps itself (names of what every entity can have, `ui.components.attributes.names`
of HA's frontend) are those of the newest HA; `frontend/src/utils/flow/olderHaWords.ts` gives an older HA the
word it still shows.

`states` has HA's words for states, by the place HA keeps them at: a domain (`"sun"`), a device class
(`"binary_sensor.door"`) or an entity of an integration (`"sun.binary_sensor.solar_rising"`), each with
state → word (`{ "below_horizon": "Unter dem Horizont" }`). The values of an attribute have a place of
their own (`"climate:hvac_action"`). `attributes` has HA's names of attributes at the same places
(`"climate"` → `{ "fan_mode": "Lüftermodus" }`).

## GET /api/editor/device-words?lang=de&domains=light,mobile_app

HA's words of device triggers, conditions and actions for these integrations, below `device_automation`:
`{ light: { "action_type.turn_on": "{entity_name} einschalten", "extra_fields.brightness_pct": "Helligkeit" },
mobile_app: {…} }`. Every asked integration has an entry, an empty one when HA has no words for it. From
`frontend/get_translations` (category `device_automation`, `integration` = the list); each integration is
asked once and cached 10 minutes per language (same languages as the catalog). `domains` is comma-separated;
names that are no integration (`[a-z0-9_]`, up to 64 characters) are skipped, at most 50 are kept. The
placeholders (`{entity_name}`, `{subtype}`) are filled in by the UI, as text.

## GET /api/editor/flows/:entityId

`{ entityId, kind: "automation" | "script", config, entityNames, statePlaces, isEditable, deviceNames, deviceEntities }`: the config as HA keeps it
(`automation/config`, `script/config`), the names of all entities it mentions and where HA's words for
their states are (as in `GET /api/entities`; only those that have a place of their own).
`isEditable` is true when the flow lives in automations.yaml / scripts.yaml (REST
`GET /api/config/<kind>/config/<key>` finds it) and is not built from a blueprint. The key is the
automation's `id`, or the script's unique ID from the entity registry (it stays the same when the
entity ID is renamed). `400 FLOW_UNSUPPORTED` for other entries. `404 FLOW_GONE` (`params.entityId`) when HA
does not find it: deleted, or for a moment while HA reloads its automations (no error in the log). Saving,
duplicating, deleting and renaming references answer the same.

**A flow disabled in HA** (registry `disabled_by`; HA never sets it up, so `automation/config` /
`script/config` do not find it) is read from its file by the registry's unique ID instead (0.17.3, Fund
109; `editor/disabled-stored.ts`): `config` is the stored one, for a flow from a blueprint filled with
its values by HA (`blueprint/substitute`, the flow's own keys on top), which is what HA hands out for an
active one; when HA cannot fill it (file gone, a required value missing) the stored config with
`use_blueprint`, as for a flow that stands still. `isEditable`, `blueprint` and `ownMode` are as for
an active flow, and saving works the same. Only the registry decides, never a state. A disabled flow
outside automations.yaml / scripts.yaml (a package, another YAML file) cannot be read at all: HA sets
it up only once it is enabled and hands out no file but those two (measured on HA 2026.12.3, 0.17.3,
Fund 116). It is not gone, so the answer is `404 FLOW_DISABLED_ELSEWHERE` (`params.entityId`;
`editor/flow-errors.ts`, thrown in `disabled-stored.ts`), and the tab "Ablauf" says what is; every
write of such a flow answers the same, nothing is ever written to such a file. Only HA's answer "not
found" for the file means that: a read of automations.yaml / scripts.yaml that failed (time limit,
answer too large, an error of HA) is answered as that error (`504 HA_TIMEOUT`, `503 HA_UNREACHABLE`,
`502 HA_ANSWER_TOO_LARGE`), not as "elsewhere" (0.17.3).

A flow built from a blueprint also has `blueprint` (its path, read from the stored config) and, only when
the stored config has its own `mode` beside `use_blueprint`, `ownMode` (HA lets it win over the
blueprint's; `config` is already filled in and cannot tell). The mode row shows it read-only with
"eigener Wert dieser Automation" (0.17.0).

`deviceNames` and `deviceEntities` are about its device blocks only: the name of each device (`null` when HA
no longer has it), and for each entity as the blocks name it (newer HA: the registry ID, older: the entity ID)
its entity ID (`null` when HA no longer has it); the names of those entities are in `entityNames`. Both are
empty without device blocks, and when HA does not hand out its registries (`config/device_registry/list`,
`config/entity_registry/list`, read only for flows with device blocks).

## PUT /api/editor/flows/:entityId

Body `{ "config": { … }, "base": { … } }`: the whole config, as GET returned it plus the edits. Fields the
editor does not know must come back unchanged. `base` (optional) is the config the edits started from;
without it the save overwrites whatever HA has. The backend writes it with REST `POST /api/config/<kind>/config/<key>`;
HA validates it and reloads the flow. For automations the `id` is always set to the stored one.

- Returns the saved flow (same shape as GET) with `FLOW_SAVED`. It is built from HA's file, read right
  after the POST (HA writes it before it answers, in its own spelling: old `trigger`/`condition`/`action`
  become `triggers`/…), not from HA's running config, which HA reloads in the background (0.17.0). If
  reading it back fails, from the sent config.
- `400 FLOW_NOT_EDITABLE` (`params.entityId`) when `isEditable` would be false.
- `400 FLOW_INVALID` (`params.reason`, HA's own text) when HA rejects the config.
- `409 FLOW_CHANGED_IN_HA` (`params.entityId`) when HA's config is no longer `base` (key order aside):
  someone changed the flow meanwhile; nothing is written. Not when HA only still shows HomeAce's own saves
  of the last 30 s or the config before them (HA reloads in the background). Saving again with HA's
  current config as `base` overwrites it on purpose. **Save guard:** since 0.17.0 the same message ID
  answers a refused save of a scene or of helper, group or template settings, and since 0.17.3 of the
  values of a blueprint automation (Fund 65; its text names the entity, not the kind); there HA answers
  a save at once, so no 30-s list is needed. **Not when HA already holds exactly what is sent** (0.17.3,
  Session 146): an earlier try got through and only its answer was lost (HA dropped away, the page said
  "… Bitte noch einmal speichern."), so the second save is taken, whatever `base` says. It overwrites
  nobody's work, and it compares content only, never a live state. One rule for all six save places
  (`refuseIfChangedInHa` with `sent` in `common/api/save-guard.ts`): a flow as it would be written (with
  the id the server sets), a scene's devices and values, helper, group and template settings with the
  sent ones laid over HA's, blueprint values as checked. "Auf Version N umstellen" needs none: its
  `base` is read right before each try. Tests `common/api/save-guard.spec.ts`, `editor/save-guard.spec.ts`
  and one case per service.
- `400 NUMBER_NOT_EXACT` when the config holds a whole number beyond 2^53. Every write of a flow or
  scene config can answer it (save, duplicate, keep more runs, bring back a version or from the trash:
  `HaRestService.post`), deleting too (`prepareDelete`). The flow's answer has `hasUnsafeNumber: true`
  and `isEditable: false` then.
- `400 VALIDATION_FAILED` with `fields` (`config.actions.0.alias`: `MAX_LENGTH`, `INVALID_VALUE` for a
  line break, `IS_STRING`) when a block's description (HA's `alias` of a trigger, condition or action,
  0.17.0 Fund 17) is new or changed and is no single line of at most 100 characters
  (`core/flow/descriptions.ts`); a number is taken, as HA makes it text. One HA already has (running
  or in its file) stays as it is, whatever its value (compared as JSON), wherever its block moved. The
  flow's own `alias` (its name) and values inside `data`, `event_data`, `options`, `target`,
  `variables` are no descriptions (review 16.12., finding 20). Nothing is written.

## Template helpers: /api/helpers/templates

Through HA's own dialogs, with the checks of [features/helpers.md](features/helpers.md#template-helpers).
Only the entity ID, the kind, the name and the settings come from the client.

- `GET /api/helpers/templates/words?lang=de` → HA's words for the form in that language (German for
  anything else): `{ fields, kinds, deviceClasses: { sensor, binary_sensor }, stateClasses }`, kept an hour.
- `POST /api/helpers/templates` creates a sensor or binary sensor (`HELPER_CREATED`, 201):

  ```json
  {
    "kind": "sensor",
    "name": "Solar surplus",
    "categoryPath": "Energy",
    "settings": { "state": "{{ states('sensor.pv') | float - 300 }}", "deviceClass": "power", "stateClass": "measurement", "unit": "W" }
  }
  ```

  Returns `{ "entityId": "sensor.solar_surplus" }`. A binary sensor has `state` and `deviceClass` only.
- `GET /api/helpers/:entityId/template` → `{ kind, isEditable, settings, lockedSettings, templates, device }`:
  `settings` as above for sensor and binary sensor, `null` for the other kinds; `lockedSettings` the
  settings this HA version does not let change after creating (`["deviceClass"]` for a binary sensor
  before HA 2026.5, read from HA's entity registry), else `[]`; `templates` every formula HA stored
  (`[{ field, template }]`, any kind); `device` `{ id, name }` or `null`.
- `PUT /api/helpers/:entityId/template` `{ settings, base? }` saves a sensor or binary sensor
  (`HELPER_SETTINGS_SAVED`) and answers like GET. Settings left out keep what HA has; `null` empties a
  field; nothing changed saves nothing. Another value for a setting in `lockedSettings` is refused.
  `base` (0.17.0): GET's `settings` the edits started from; HA's differ → `409 FLOW_CHANGED_IN_HA`,
  nothing written (as for `/settings`).
- `DELETE /api/helpers/:entityId` deletes a template helper of any kind (`HELPER_DELETED`);
  `POST /api/entries/:entityId/duplicate` copies a sensor or binary sensor.
- Errors (`400`, with `params`): `TEMPLATE_KIND_UNKNOWN` (`kind`), `HELPER_SETTINGS_INVALID` (`field`,
  `reason`: `format`, `empty`, `tooLong`, `unit`, `stateClass`), `TEMPLATE_ONLY_IN_HA` (`field`, a field
  HA requires that HomeAce Studio does not know), `TEMPLATE_SETTING_LOCKED` (`field`, a setting in
  `lockedSettings` with another value; nothing is saved), `TEMPLATE_REFUSED` (`field`, HA refused the form or set
  up no entity), `HELPER_NOT_EDITABLE` for anything but a template helper, and for changing the kinds that
  are changed in HA; `404 ENTRY_NOT_FOUND`. Bad shapes are refused as `VALIDATION_FAILED`.

## POST /api/templates/render

"Ergebnis jetzt" (0.17, pool #7): HA renders one template once, read only, and HomeAce forgets it at
once (WS `render_template` with `strict: true`, `report_errors: true`, `timeout: 3`, HA's own time
limit; the first answer only, then unsubscribed). Nothing is saved, nothing runs.

- Body `{ template }`: a text, not empty, at most 10,000 characters, no half character pairs (`400`
  otherwise). Nothing else is taken: no variables, no entity.
- `200` → `{ result, isCut, entities, watchesAll, warning? }`: HA's result (number, true/false,
  text, list), at most 2,000 characters: a longer text is cut, a longer list or object comes as its
  cut JSON text, and `isCut` is `true` (the page shows 300 characters anyway); the entities HA
  watches for it ("Beobachtet", entity IDs only, at most 50) and whether it watches every state.
  Or `{ error }`: HA's own words (a typo, an unknown filter, the time limit), without control
  characters, at most 500 characters. Or `{ superseded: true }`.
- **One at a time per person** (the HA user from the ingress headers; local and demo share one): while
  a render of that person runs, only the newest request waits; an older waiting one is answered
  `superseded` without reaching HA. The browser sends only after a pause in typing.
- Demo: a small reader for simple formulas (`demo/fake-ha/templates.ts`); anything else answers an
  error that says so.

## POST /api/flows · DELETE /api/flows/:entityId

`POST` body `{ kind: "automation" | "script", name, categoryPath? }` creates an empty flow in
automations.yaml / scripts.yaml (REST `POST /api/config/<kind>/config/<key>`) and sorts it into the folder.
An automation gets the current time in milliseconds as `id` (like HA's editor), no triggers and no actions,
so it never runs on its own; a script gets a key from its name (`Gute Nacht` → `gute_nacht`, `_2`, `_3`, …
when taken) and an empty sequence. The backend waits up to 5 s for HA to register the entity.
Returns `{ "entityId": "automation.licht_flur" }` with `FLOW_CREATED`; `400 FLOW_INVALID` when HA
rejects it.

`DELETE` removes the flow from its file (REST `DELETE /api/config/<kind>/config/<key>`), its favorite and
note, and its category if HomeAce Studio created it and it became empty. `FLOW_DELETED`;
`400 FLOW_NOT_EDITABLE` for flows outside those files; `503 TRASH_NOT_KEPT` when no backup for "Kürzlich
gelöscht" could be kept (nothing is deleted then; same for `DELETE /api/scenes/:entityId`).

## AI access: GET/PUT /api/mcp · POST /api/mcp/token

`GET` → `{ isEnabled, token, path: "/mcp", containerPort, hostPort, isAddon, isAvailable, lastConnection,
isTokenForeign }`. `isTokenForeign` (0.18.0) is true when the kept token is not in the form HomeAce makes
(`hac_` + 32 characters of its alphabet, `hasMcpTokenForm`), e.g. typed into the overlay by hand: it
opens nothing until `POST /api/mcp/token` makes a new one.
`hostPort` is the host port the user mapped in the app's network settings (Supervisor
`/addons/self/info`), null while none is set; outside the app it is the container port. `PUT`
`{ isEnabled }` switches access on or off (`MCP_SAVED`; the first switch-on creates a token).
`POST /api/mcp/token` replaces the token (`MCP_TOKEN_RENEWED`). Overlay field `mcp`.
In the demo app (`DEMO_ADDON`, see `GET /api/preferences`) the AI access is off: `isAvailable` is
false, `PUT` and `POST /api/mcp/token` answer `403 DEMO_UNAVAILABLE`, and the endpoint on 8098 is
never started.

## AI plans: GET /api/ai-plans · POST /api/ai-plans/:id/apply · POST /api/ai-plans/:id/reject

`GET` → plans, newest first: `{ id, title, reasoning, client, createdAt, status: "open" | "applied" |
"partial" | "rejected", operations, appliedOperationIds, decidedAt }`. An operation is
`{ id: "op1", type: "renameFolder", from, to }` or `{ id, type: "moveEntry", entityId, registryId?, entryName, to,
currentFolder, kind }`, each with `state`: `ok`, `gone` (folder or entry no longer exists, or another entry has the
entity ID: `registryId` is HA's own ID from when the plan came in), `done`
(already true) or `conflict` (rename target exists; entry cannot have a category).
`apply` `{ operationIds }` runs the chosen operations that are still `ok` (renames first, through
`POST /api/categories/rename` logic; moves like `POST /api/entries/:id/move`) →
`{ appliedCount, failed: [{ operationId, messageId }] }`, `AI_PLAN_APPLIED`. A chosen operation that no longer
fits (`gone`, `conflict`) stands under `failed` too (0.18), one already true does not. The plan becomes `applied`
when every operation is true afterwards, else `partial`. `reject` → `AI_PLAN_REJECTED`.
`404 AI_PLAN_NOT_FOUND`, `409 AI_PLAN_CLOSED` for decided plans.

## MCP endpoint (own port 8098, not under /api)

Streamable HTTP, stateless: `POST /mcp` with `Authorization: Bearer <token>`. `503` while switched
off, `401` for a missing or wrong token and for every request while the kept token is foreign (same
answer, no reason), `405` for GET/DELETE, `413` above 1 MB. Tools:
`list_folders`, `list_entries` (`folder`, `includeSubfolders`, `kind`), `propose_folder_plan`
(`title`, `reasoning`, `operations` with `renameFolder` / `moveEntry`, at most 200; folder paths `from` /
`to` at most 255 characters like the REST routes, a `to` with a control character or half a character
pair is a problem like there (0.18.0); every problem is returned at once and nothing is saved; at most 10
open plans) and `get_plan_status` (`planId`).

## Check-up: GET /api/checkup · POST/DELETE /api/checkup/ignore

`GET` → `{ findings, unread, ignoredCount, checkedAt }`. `unread` is the list of disabled flows and template
helpers HomeAce could not read, as in `GET /api/dependencies/:entityId`: a helper called `unused` may be used by one of
them, so the card "Unbenutzter Helfer" names them below its rows (0.17.3). A finding is `{ key: "gone:automation.x", kind, entityId,
name, entryKind, refs: [{ entityId, name, since }], lastTriggered, isOn, failedAt, error, blueprint? }`
with `kind`:
- `standStill`: an unavailable automation or script whose stored config names a blueprint; `blueprint`
  is `{ name, path, reason, step?, detail? }`, `reason` `missing` (no such file), `broken` (HA cannot load
  it), `unfinished` (a step of the blueprint is not filled in; `step`: its `section` and `kind`),
  `needsInput` (it asks for a value the flow lacks), `refused` (HA refuses what it makes with the values;
  `detail`: HA's reason) or `unknown` (HA's log says it). Until 0.17.1 the last three and `unfinished`
  were all `needsInput`. Such a flow gets no `stale` finding;
- `gone`: the flow names an entity (in an `entity_id` field, a target, or `action: script.x`) that is
  neither in the states nor in the entity registry (`action: script.x` also counts when `x` is the key of a
  script in scripts.yaml, which stays the same when the script entity is renamed);
- `unavailable`: such an entity is `unavailable`; `since` is its `last_changed`;
- `failed`: the newest run HA kept of an automation or script ended with an error; `failedAt` is its
  start, `error` HA's text (`isErrorHidden: true`: a part of it was left out, as in a run). The key carries
  the start (`failed:automation.x:2026-…`), so ignoring hides this failure only and a later one shows again;
  a newer run that went fine makes it go away;
- `unused`: an HA-managed helper (input_*, counter, timer, schedule) whose entity ID appears in no
  automation or script config (templates included) and in no scene or group; dashboards are not checked.
  A helper created less than 7 days ago is not reported (registry `created_at`);
- `stale`: an automation whose `last_triggered` is older than 30 days; one that never ran counts from
  its registry `created_at` (unknown: reported);
- `nameInFile` (0.17.3, question 4b): the entry's own file (`alias` in automations.yaml / scripts.yaml, a
  scene's name in scenes.yaml, a stored helper's name) says another name than the entry, and HomeAce can
  write it; `fileName` is that name. Not for packages or a flow with a large unquoted number. Only entries
  with a name of their own in HA's registry are read from their file (`nameCandidates`), a read is kept
  while HA says the same about the name (`checkup/names-in-files.service.ts`). "Alle angleichen" goes
  through `POST /api/entries/align-names`.
Disabled entries are skipped, except for `nameInFile` (only the file decides). The data comes from a
shared snapshot (`snapshot/`), cached 20 s and dropped on every live change and when HomeAce writes a
name into a file.
`POST /ignore` `{ key }` hides a finding (overlay `checkupIgnored`, `CHECKUP_IGNORED`), `DELETE /ignore`
shows all again (`CHECKUP_RESTORED`).

## Entitäten einsortieren: /api/entity-sorting

The tool computes its proposals in the browser; the backend serves the data and moves in batches
([features/entity-sorting.md](features/entity-sorting.md)).

- `GET` → `{ entities, devices, areas, floors, integrations, flows, folders, memory }`. `entities` are all
  plain entities: registry entries (disabled ones too) and state-only ones (`isInRegistry: false`), without
  automations, scripts, scenes and helpers. Each has `registryId` (HA's own ID, only with a registry entry), `deviceId`, `areaId` (own or the device's),
  `deviceClass`, `entityCategory` (`diagnostic`/`config`/null), `integration` (domain), label names,
  `categoryPath`, `isDisabled`, `isHidden`. `devices` carry `manufacturer` and `model`, `areas` their
  `floorId`. `integrations` maps a domain to its name (empty when HA does not hand them out). `flows` are
  the entries that use entities: `{ entityId, name, kind, categoryPath, uses: [{ entityId, roles }] }`.
  `folderKinds` says per folder what lies in it (entry kinds, `entity`, or `empty`).
  `memory` is the overlay `entitySorting`: `rules`, `rejected` (`[{ bundleKey, paths }]`), `ignored`
  (bundle keys), `areaParent` (where new area folders go: `""` top level, a path, or null) and `lastRun` (`{ runId, at, moves: [{ entityId, registryId?, from, to }] }`).
- `PUT /memory` `{ rules, rejected, ignored, areaParent }` replaces them (`ENTITY_SORTING_SAVED`); `lastRun` stays.
  A rule is `{ conditions: [{ type, value }], target }` with `type` one of `label`, `area`, `floor`,
  `manufacturer`, `integration`, `domain`, `deviceClass`, `nameContains` (area, floor: ids; label: its name); the
  target may hold `{area}` and `{floor}`.
- `POST /moves` `{ runId, moves: [{ entityId, registryId?, categoryPath }] }` (at most 100) moves one batch and
  answers per entity `[{ entityId, status, from }]` with `status` `moved`, `unchanged`, `notInRegistry`
  or `failed` (`ENTITY_SORTING_MOVED`). `registryId` (HA's own ID, at most 64 characters, only compared): when
  another entity has the `entityId` by now, nothing is moved and the status is `notInRegistry`; `/undo` compares the kept one. A new `runId` starts a new last run; batches with the same one
  add to it. Each `entityId` (here and in `/undo`) must be an entity ID HA can have
  (`@IsPossibleEntityId`, 0.18.0), else `400 VALIDATION_FAILED`.
- `POST /undo` `{ runId, entityIds }` (at most 100) moves them back to `from`; an entity whose folder
  changed since the run is left alone (`changed`). Done ones leave the run, an empty run is gone
  (`ENTITY_SORTING_UNDONE`). A `runId` that is not the last run: 404 `ENTITY_SORTING_RUN_NOT_FOUND`.

## Dependencies: GET /api/dependencies/:entityId

What an entry uses and who uses it. Works for every entity ID (automation, script, scene, helper, or any
other entity, which then only has users). `unread` (not in the example) names the automations and
scripts HomeAce could not read, `{ entityId, name, isFailed? }` each: disabled in HA and in no file HA
hands out (`snapshot.disabledUnread`, Fund 116), or, with `isFailed: true`, HA did not hand the file
out this time (`snapshot.disabledFailed`: time limit, answer too large, an error of HA), or not the formulas of
a template helper (0.18.0). The same list
for every entity (`snapshot/unread-flows.ts`); the tab says below "Wird benutzt von" that it cannot
tell whether they use it, with one sentence per reason:

```json
{
  "entityId": "automation.terrace_light_on_motion",
  "uses": [
    { "entityId": "light.terrace", "name": "Terrace light", "roles": ["condition", "action"], "exists": true,
      "alsoUsedBy": [{ "entityId": "script.terrace_evening_mood", "name": "Terrace evening mood", "roles": ["action"] }] }
  ],
  "usedBy": []
}
```

- `roles`, in this order: `trigger` (a trigger listens to it), `condition` (a condition, `if`, `while`,
  `until` or a wait checks it), `action` (an action switches or sets it), `member` (a scene or group
  contains it), `value` (a template in an action reads it), `call` (an action starts it: script, scene,
  automation, also `action: script.x`).
- Sources: the configs of all automations and scripts (`entity_id` fields and targets; inside templates
  only IDs of entities that exist, so `states.sensor` is not taken for one) and the `entity_id` attribute
  of scenes and groups, group helpers included. Scripts called by their key are mapped to their entity
  ID. Dashboards are not covered; device IDs and areas in targets are not resolved.
- `exists`: false when neither the states nor the entity registry know the entity (the check-up's
  `gone`); `name` is null then.
- Reads the same shared snapshot as the check-up (20 s, dropped on every live change).
- **Flows disabled in HA count** (0.17.3, Fund 111): what they use and whom they use comes from their
  files (`snapshot.disabledConfigs`). Before, a real HA showed "Wird benutzt von 0" for a helper only a
  disabled automation uses, and the disable and delete dialogs did not name it.

## Shared reading of the home: POST /api/snapshot/renew

Check-up, batteries, areas and dependencies are made from one reading of the home, shared for 20 s. An open page calls
this once a minute before it asks for them (0.18): a reading older than 5 s is dropped, the next request reads HA
anew. No body, `data` is `null`. It asks HA nothing itself, and calling it often reads HA at most every 5 s.

## Area view: GET /api/entry-areas

The areas of every entry, own or derived, for the area view:

```json
[
  { "entityId": "automation.arm_alarm_when_leaving",
    "areas": [{ "areaId": "hallway", "name": "Hallway", "source": "uses",
                "via": { "entityId": "alarm_control_panel.home", "name": "Alarm panel" } }] },
  { "entityId": "input_boolean.guest_mode",
    "areas": [{ "areaId": "hallway", "name": "Hallway", "source": "usedBy",
                "via": { "entityId": "automation.arm_alarm_when_leaving", "name": "Arm the alarm when everyone left" } }] }
]
```

- `source`: `own` (the entry has the area in HA; then it is the only one and `via` is null), `uses`
  (a device or entity the flow, scene or group uses is in it; the entity's own area, else its
  device's), `usedBy` (only when neither of those gives one: an automation or script that uses the
  entry is in it, with its own or `uses` areas; one step, not further).
- Several areas are sorted by how many used things are in them, then by name; the first one is what
  "Ordnung in einem Klick" goes by unless the user picks another.
- Areas HA no longer has are ignored. Uses the dependency index and the shared snapshot (20 s,
  dropped on every live change). Sorting into folders uses the normal move
  (`POST /api/entries/:entityId/move`), one entry after another.

## Run history: GET /api/traces/:entityId

The runs HA kept of an automation or script (`trace/list`, then `trace/get` for each), newest first:

```json
{ "entityId": "automation.solar_surplus_to_wallbox", "storedTraces": 5,
  "runs": [{ "runId": "…", "startedAt": "2026-11-21T11:20:00Z", "finishedAt": "2026-11-21T11:20:00.4Z",
    "result": "error", "lastStep": "action/0", "error": "Entity switch.wallbox is unavailable",
    "start": { "triggerIndex": 0, "entityId": "sensor.solar_surplus", "from": null, "to": "1840",
               "description": "numeric state of sensor.solar_surplus", "by": "trigger" },
    "configAtRun": "current",
    "steps": [{ "path": "condition/0", "at": "…", "result": { "result": true }, "error": null }] }],
  "todaysConfig": { "id": "…", "alias": "…", "triggers": […], "actions": […] } }
```

- `result`: `finished`, `conditionsFailed`, `error`, `running`, `cancelled` (ended from outside, e.g.
  restarted by a new trigger), `ignored` (was already running: HA's `failed_single` / `failed_max_runs`),
  `stopped` (a stop action), `unknown`.
- `steps`: every recorded step in time order with HA's path and of HA's `result` what the page reads
  (conditions: `result`, one level deeper `state` / `wanted_state`; if / choose: `choice`; delays: `delay`;
  "Warten bis": `wait.completed`, `wait.trigger.idx` / `id`).
- The value of a password helper stays out (0.18): `start` and a step's `result` carry
  `isStateHidden: true` instead, errors "…" for the values we know and, in such a flow, for what HA quotes
  and `isErrorHidden: true` where that took a part out
  ([features/run-history.md](features/run-history.md#rules), also what may still be in an error).
  The UI maps a path to its block: `action/1/then/0` is `actions[1].then[0]`; if-conditions sit under
  `action/1/if/condition/0`.
- `start.by`: `trigger`, `user` (run by hand), `flow` (started by another automation or script).
- `storedTraces`: the config's `trace.stored_traces`, HA's default 5.
- `todaysConfig` (0.17.3): today's config the runs were compared with (`configAtRun`), read like the
  flow tab reads it (`GET /api/editor/flows/:entityId`); `null` for anything but an automation or
  script. The UI marks a run only while the flow it shows has the same triggers, conditions and actions:
  right after a save or a change in HA it may show a newer one for a moment.
- `configAtRun` (0.17.3): whether the run ran the flow as HA has it now. `current`: the triggers,
  conditions and actions (a script: `sequence`) HA kept with the run (`trace/get` → `config`, filled in
  from its blueprint) are the same as today's, names of steps and the head left out; only then may the UI
  put the run on today's blocks. `older`: they differ (edited, a new blueprint version, another value).
  `unknown`: the run came without its config (HA dropped it between `trace/list` and `trace/get`) or
  HomeAce has none of today's (disabled and in no file it can read, or a blueprint HA cannot fill in).
  The UI marks nothing for `older` and `unknown`. Rule and reasons in
  [features/run-history.md](features/run-history.md#a-run-of-an-older-flow-0173).
- Other kinds, and flows without an `id` / key (HA keeps no runs for them): `runs: []`.
- A flow disabled in HA (registry `disabled_by`): HA does not hand out its config, but still has the runs
  it made before (seen on 2026.12.3, `trace/list` and `trace/get`). They are listed, with
  `storedTraces` from its file (0.17.3, Fund 110; before: `500`).
- One that is disabled and in no file HomeAce can read (a package; Fund 116): its runs are listed too,
  by the `unique_id` of the registry, with HA's usual `storedTraces` (before: `404 FLOW_GONE`).
- `404 FLOW_GONE` (`params.entityId`) when HA does not find the flow and it is not disabled: deleted, or
  for a moment while HA reloads it. Never a `500` for that.

`PUT /api/traces/:entityId/stored` `{ "count": 20 }` (1–50) writes `trace.stored_traces` into the flow's
config, nothing else (`TRACES_KEPT`); `400 FLOW_NOT_EDITABLE` for flows outside automations.yaml /
scripts.yaml. The state before is kept as a version of its own first, also within the ten minutes after
a save in HomeAce (docs/features/versions.md); the write goes on when that fails.

## GET /api/messages?lang=de

The backend catalog: message ID → text, for `de` (default) and `en`. Placeholders like `{path}` are filled from
`data.params` of an error. Sent with `Cache-Control: no-cache` and an ETag, so reloads cost a `304`.

## Settings per HA user: GET /api/preferences · POST /api/preferences/import · PUT /api/preferences/:name

The user always comes from the headers HA's Supervisor adds to every ingress request
(`X-Remote-User-Id`, `-Name`, `-Display-Name`; `backend/src/preferences/ha-user.ts`), never from the
body, so nobody can write another user's settings. As an app, port 8099 only answers ingress
(`backend/src/ha/ingress-only.ts`), so nobody else can set them; locally and in the demo there is no user.

- `GET` → `{ user: { id, name } | null, values, surroundings }`. `values` is `null` without a user or on
  the user's first visit (nothing kept yet). `surroundings` = `{ place, noLoginUnsafe, container }` says
  where HomeAce runs (`backend/src/surroundings/`, [architecture.md](architecture.md#where-homeace-runs)).
  `place`: `app`, `demoApp` (demo mode with `HOMEACE_INGRESS_ONLY`, injection token `DEMO_ADDON` in
  `ha/ha.constants.ts`: the UI shows the "DEMO" mark and leaves out what has no part in it),
  `container`, `demo` or `local`. `container` is null everywhere but in HomeAce's own container; there
  `haUrl` is HA as the browser opens it (`HA_PUBLIC_URL`) and `dataFolder` the folder with HomeAce's own
  files (the one of `OVERLAY_FILE`), `outdatedHa` = `{ version, minVersion }` when HA is older than HomeAce
  needs, else null. HA's address for the server and the token are
  never part of the answer.
  `noLoginUnsafe` is true only when HomeAce started open without a login on
  `HOMEACE_NO_LOGIN_UNSAFE` (injection token `NO_LOGIN_UNSAFE`, `auth/request-guard.providers.ts`):
  the UI shows a strip at the top. Only yes or no, nothing about addresses or ports.
- `POST /import` `{ values }` → the user's settings afterwards. Only the first device imports; when the
  user already has settings they win and nothing changes (one step in the overlay queue, so two
  devices opening at once cannot both import).
- `PUT /:name` `{ value }` → the user's settings. Values are booleans, finite numbers or strings up to
  200 characters; names letters and digits (`preferences/preference-values.ts`), at most 50 per user.
- Errors: `PREFERENCES_NO_USER` (400, no HA user), `PREFERENCE_INVALID` (400, bad name or value).
- Kept in the overlay under `userPreferences[<HA user ID>]`.

## Own themes per HA user: GET /api/themes · POST /api/themes · PUT /api/themes/:id · DELETE /api/themes/:id

Themes the user made or imported ([features/themes.md](features/themes.md)). The user comes from the
ingress headers as for the settings, never from the body. Without a HA user (locally, in the demo)
own themes stay in the browser and these endpoints answer `THEMES_NO_USER`.

- Everything is in the theme file format (`core/themes/themeFormat.ts`) plus `id` (`own-` and twelve hex
  digits). `GET` → the user's list.
- `POST` `{ theme }` → `{ id, themes }`. The theme goes through the same check as in the browser's gate
  (`checkThemeValue`, `core/themes/checkTheme.ts`): only known fields, colours only as `#rrggbb`, names
  as plain text. A name another own theme has gets " (2)"; nothing is overwritten.
- `PUT /:id` `{ theme }` → the user's list. The editor saved an own theme: checked the same way, it
  keeps its id (so a chosen theme stays chosen) and its place; its name stays unique among the user's
  other themes.
- `DELETE /:id` → the user's list without it.
- Errors: `THEMES_NO_USER` (400), `THEME_INVALID` (400, no usable theme), `THEME_LIMIT_REACHED` (409,
  at most 20 per user, `params.count`), `THEME_NOT_FOUND` (404, also for another user's id).
- Kept in the overlay under `userThemes[<HA user ID>]`, checked again whenever it is read (the file can
  be edited by hand).

## Scenes: /api/scenes

Scenes are edited without switching anything: the values go into scenes.yaml through HA's config API
(`config/scene/config/<id>`, the scene entity's unique_id), unlike HA's own editor, which switches the
devices to "photograph" them.

- `POST /api/scenes` `{ name, categoryPath? }` creates an empty scene in scenes.yaml (`{ id, name,
  entities: {} }`, the id is the current time in milliseconds like HA's editor), waits for HA to register
  it (like `POST /api/flows`) and sorts it into the folder (scope `scene`). Returns `{ entityId }` with
  `FLOW_CREATED`; `400 FLOW_INVALID` when HA rejects it. Activating it switches nothing until devices
  are added.
- `GET /api/scenes/:entityId` → `{ entityId, isEditable, devices: [{ entityId, name, domain, values,
  current }], temperatureUnit }`. `temperatureUnit` is the unit HA shows temperatures in (WS
  `get_config` → `unit_system.temperature`, `"°C"` or `"°F"`; `"°C"` when it cannot be read), read
  with every scene. `values` is what the scene sets (HA's state plus attributes; a plain `"off"` in
  scenes.yaml comes as `{ state: "off" }`), `current` what the device does now (`{ state, attributes }`,
  e.g. a light's `supported_color_modes`). Scenes outside scenes.yaml: `isEditable: false`, devices from
  the scene's `entity_id` attribute, `values: null`. The value of a password helper comes sealed (0.18):
  `values.homeace_hidden_state` instead of `values.state`, `current.hiddenState` instead of `current.state`.
  `isHelperGone: true`: HA has no state for this text helper any more (deleted, renamed, disabled).
  Save and preview take it back in the same place (never beside a `state`). One changed here that HomeAce
  cannot open since its restart: a save gives `400 SCENE_HIDDEN_VALUE_LOST` (`params.entityId`), a preview
  leaves only that device as it is and names it in `leftOut`. An open or missing
  `state` for such a helper gives `400 SCENE_HIDDEN_VALUE_OPEN` (`params.entityId`); a save takes only the one
  HA's scene has already, a preview none.
- `GET /api/scenes/device/:deviceId` → one such device with its current state as `values`, the starting
  point when it joins a scene.
- `PUT /api/scenes/:entityId` `{ entities: { "light.x": { "state": "on", "brightness": 64 } } }` saves
  them (`SCENE_SAVED`) and answers like GET. Name, id and the rest of the config stay; HA's `metadata`
  keeps its entries for remaining devices, new devices get `{ entity_only: true }`.
  `400 SCENE_NOT_EDITABLE` outside scenes.yaml. Optional `base` (0.17.0): the devices and values the edits
  started from (GET's `devices` as `{ entityId: values }`). When HA's differ (key order aside),
  `409 FLOW_CHANGED_IN_HA` (`params.entityId`) and nothing is written; name and icon do not count, a save
  keeps HA's. Saving again with HA's current values as `base` overwrites on purpose.
- `entities` (save and preview) and `base` are checked before anything else (0.18.0,
  `scenes/scene-entities.ts`) and copied into a fresh object: `entities` at most 200 devices
  (`SCENE_MAX_DEVICES` in `core/scenes/limits.ts`, `base` has no limit: HA's scene can be bigger and is
  saved smaller; else `400 SCENE_TOO_MANY_DEVICES` with `params.max`,
  "… Größere Szenen bearbeitest du in Home
  Assistant."), each key an entity ID HA can have, each value an object whose `state` is text, a number,
  true/false or null (else `400 SCENE_VALUES_INVALID`, which names no value). Nothing is written or
  switched then. Attributes stay as they are (HA keeps any; the body limit bounds them). Scenes the app
  loads always pass.
- `DELETE /api/scenes/:entityId` deletes a scene from scenes.yaml (`FLOW_DELETED`): its last config goes
  into the trash first ("Kürzlich gelöscht", 30 days, with its versions), its extras and an emptied
  folder go too. `400 SCENE_NOT_EDITABLE` outside scenes.yaml.
- `POST /api/scenes/:entityId/preview` `{ entities, trialId? }` → `{ leftOut: [entityId] }` shows values on
  the devices now (`scene.apply`, `SCENE_PREVIEW_SHOWN`). The first time the trial touches a device, the backend keeps its
  state. `trialId` (8 to 64 letters, digits, `-`) is made by the page for each trial; without it all such
  trials of the scene count as one. After the trial's way back it switches nothing and answers the same.
- `POST /api/scenes/:entityId/restore` `{ entityIds?, trialId? }` (at most 200, each at most 255
  characters) applies the kept states again and forgets them (`SCENE_RESTORED`): the given devices, e.g.
  after trying one, or without any the whole trial, which ends it. A device another trial switched since
  stays with that one. No snapshot scene is created in HA, so nothing extra shows up there.

## Batteries: /api/battery

Every device with a battery sensor, read from HA's data (model in
[features/battery.md](features/battery.md)). Not offered through the AI access.

- `GET /api/battery` → `{ devices: [{ deviceId, name, areaId, areaName, categoryPath, manufacturer, model,
  kind, deviceType, labels, batteryEntityId, percent, reportsLow, lastReportedAt, unavailableSince,
  silentAfterHours, silentRule, isSilent, isWeak, batteryType: { text, source } | null, usedBy: [{
  entityId, name, kind }], isPhone, isWatched }], counts: { all, unwatched, weak, silent, needsCare,
  inFlows }, settings: { lowPercent, restHours, rules, types, watch }, choices: { labels, areas,
  deviceTypes } }`. `kind`: `sensor` · `actor`; `source`: `own` · `batteryNotes`. Counts are watched
  devices only; `usedBy` never lists HomeAce's own battery notification.
- `PUT /api/battery/settings` `{ lowPercent (5–80), restHours, rules: [{ field, value, hours }] }` →
  the settings (`BATTERY_SETTINGS_SAVED`). `field`: `label` · `deviceType` · `area` · `name` (value: text the device name contains, any case); `hours` and
  `restHours` one of 12, 24, 48, 72, 120, 192, 336; at most 20 rules. Anything else `400`.
- `PUT /api/battery/devices/:deviceId/type` `{ type }` keeps an own battery type (plain text, at most
  40 characters); empty removes it (`BATTERY_TYPE_SAVED`). `404 BATTERY_DEVICE_NOT_FOUND` for an id
  that is no device with a battery.
- `PUT /api/battery/devices/:deviceId/watch` `{ watch: boolean }`: "Nicht überwachen" (false) or
  "Wieder überwachen" (true); a choice equal to the default (watched, phones not) is dropped
  (`BATTERY_WATCH_SAVED`). Same 404 as above. The notification follows right away.
- `GET /api/battery/notify` → `{ automation: { entityId, name, isOn, options } | null, wasDeleted, choices:
  [{ target, label }] }`. `wasDeleted` is true once after the automation HomeAce made was deleted in HA.
  `target`: `{ kind: "service", service: "notify.…" }` · `{ kind: "allPhones" }` (from two phones on) ·
  `{ kind: "persistent" }`; `label` of a phone is the device's name when HA's device list has a match,
  else the service name without `mobile_app_`.
- `POST /api/battery/notify` `{ name, categoryPath?, options: { percent (5–80), scope: all|used, targets
  (1–10 targets as above; "allPhones" covers the single phones, which are dropped; before
  0.15.0-preview.3 one `target`, still read from stored options),
  message (placeholders {device} {area} {level} {threshold}, at most 200 characters), silent, repeat:
  once|daily|every, everyHours: 1|3|6|12, again, quiet: { from, to } | null (HH:MM, different), language:
  de|en|fr|es|ru } }` → `{ entityId }` (`BATTERY_NOTIFY_CREATED`). Makes a normal HA automation with the
  label "Batterie" ([features/battery.md](features/battery.md#notification)). `400
  BATTERY_NOTIFY_INVALID` for options outside these rules, `400 BATTERY_NOTIFY_TARGET_UNKNOWN` for a
  target HA does not offer right now.
- `PUT /api/battery/notify/targets` `{ targets }` ("Ziele ändern", 1–10) → the status like GET
  (`BATTERY_NOTIFY_TARGETS_SAVED`). Only the target list in the automation (`battery_targets`) changes;
  same 400s as above, `404 BATTERY_NOTIFY_MISSING` without a notification.

## Versions (Git light): /api/versions

Earlier versions of automations, scripts and scenes, kept by `VersionsService` in one gzipped file per
entry under `<config folder>/versions/` (next to the overlay, part of HA backups; in memory in the demo).
An entry is found by HA's storage key through the entity registry, so renaming its entity ID keeps its
versions. Only through this API: versions hold whole configs and are never offered over MCP.

A version is taken when HomeAce Studio saves (flows, scenes, creating a flow; as HA stored it, read back
through the config API), when HA reports a reload (`automation_reloaded`, `scene_reloaded`, or
`call_service` `reload` for automation/script/scene, 2 s after the burst) and the stored config differs
from the newest version (`outside`), and on start (`offline`, with `since` = the last compare). Saves in
HomeAce Studio within 10 min join one open version; for 15 s after its own save, a reload that shows
what it saved never counts as outside (another change within those 15 s does; a write HA refuses
starts no such grace). 20 versions without a name per entry, the oldest drops out; at most 10 named
ones.

- `GET /api/versions/:entityId` → `{ ref: { kind, key, entityId }, versions: [{ id, at, source, config,
  user?, name?, openUntil?, saves?, since?, restoredFrom? }], openVersionId }`, oldest first (a scene's
  `config` with the values of password helpers sealed, as above; `goneHelpers` then names the ones HA has no
  state for any more). `source`:
  `base` · `homeace` · `outside` · `offline` · `restore` (`ai` is reserved). An entry seen for the first
  time gets its `base` version now. `404 VERSIONS_UNSUPPORTED` for other kinds and YAML-only entries.
- `PUT /api/versions/:entityId/:versionId/name` `{ name, confirmDrop? }` names (plain text, at most 40
  characters), renames, or with an empty/null name unnames a version (`VERSION_SAVED`). `400
  VERSION_NAMES_FULL` beyond 10 named, `404 VERSION_NOT_FOUND`. Unnaming a version that would drop out at
  once (20 newer ones without a name) needs `confirmDrop: true`, else `409 VERSION_WOULD_DROP` (`max`).
- `POST /api/versions/:entityId/close` closes the open version (`VERSION_CLOSED`).
- `POST /api/versions/:entityId/:versionId/restore` writes the version back to HA (the id of automations
  and scenes stays) and keeps it as a new `restore` version, so the state before stays in the list
  (`VERSION_RESTORED`). Entity IDs renamed in HomeAce Studio since that version are replaced by their
  current ones; the answer lists them as `renamed: [{ from, to, at }]`. An automation from a blueprint
  whose old value a trigger would read as a helper, or whose run setting HA would not take, is not
  written back: `422 BLUEPRINT_VALUE_FIXED_ONLY` / `BLUEPRINT_RUN_*_INVALID` (0.17.3, Fund 80).
- `GET /api/versions/trash` → `[{ kind, key, entityId, name, deletedAt, where, daysLeft, versionCount }]`:
  deleted automations, scripts and scenes, kept 30 days with their versions ("Kürzlich gelöscht").
  `where`: `homeace` · `outside`.
- `POST /api/versions/trash/:kind/:key/restore` creates the entry in HA again with its old id and keeps a
  `restore` version with `fromTrash` → `{ entityId, name, still }` (the entity ID HA gave it)
  (`TRASH_RESTORED`, `404 TRASH_NOT_FOUND`). Also with a helper value a trigger reads, where "Version
  zurückholen" gets `422 BLUEPRINT_VALUE_FIXED_ONLY` (0.17.3, Fund 80, owner 21.12.2026: after 30 days it
  would be gone): `still` then is `{ kind: "fixedOnly", name, reason }` (the `why` of the plan
  rows), else `null`. A run setting HA does not take gets `422 BLUEPRINT_RUN_*_INVALID` and stays in
  the trash: HA refuses to save it anyway (400, measured on 2026.12.3).
  Both trash routes are declared before `:entityId`.

More on the model, the trash and the UI: [features/versions.md](features/versions.md).

## Blueprints: /api/blueprints

HA's blueprint files (automation and script) as recipes; model, rules and the check in
[features/blueprints.md](features/blueprints.md). HA's `blueprint/*` commands need an HA admin, so these
routes do too. Paths contain `/` and travel as query (`?domain=automation&path=homeace/x.yaml`). Only
these routes take bodies up to 4 MB (a blueprint text has at most 1 MB); every other route keeps
Express's 100 KB, and a larger body is `413 PAYLOAD_TOO_LARGE`. A body of these routes is also counted
before it is parsed: more than 100 deep, more than 60 000 values or more than 5 000 keys in one object
is `413 PAYLOAD_TOO_LARGE` too, before any check reads it (`BLUEPRINT_BODY_SHAPE`,
[features/blueprints.md](features/blueprints.md#rules)).

- `GET /api/blueprints` → `[{ domain, path, name, description, author, sourceUrl, inputCount, isOwn,
  error, users }]` for both domains, sorted by name; `users` are the entity IDs made from it (as
  `/users`, plus those standing still on it, which HA 2025.8 does not count, and those disabled in HA,
  which HA never counts; 0.17.3, Fund 85 b), so the list needs no
  request per row. Texts are plain text (tags and invisible characters
  removed), `sourceUrl` only http(s) and cut like below, `isOwn` for `homeace/…`, `error` is HA's reason when it cannot
  load the file. A file that is gone but still named by unavailable flows gets a row of its own after
  the others: `isMissing: true`, `name` the file name, `error: null`, `users` those flows. An own
  file with versions carries `version: { number, latest, mainPath, name, isForeign? }`: the version it holds, the
  newest, its main file and the blueprint's name; a frozen copy names its main file there (the app
  shows it under that blueprint, not as a row of its own). Frozen copies found by their files without
  a history (Fund 118, e.g. written by the Preview) are marked too, as the first look at their main
  file will have them: a main file without a history (or one begun by itself) gets it built (main
  file = highest copy + 1); a main file with real saves keeps its numbers, the copies only fold
  under it. A found copy that no history here holds and the first look does not build in carries
  `isForeign: true` (under a main file with real saves, or the second of two copies of one number;
  not a copy of the newest version, which the next save takes, Fund 85): its number is the other
  app's, and nothing offers to move its automations on. Nothing is written. A missing frozen copy
  carries `copyOf`, its main file, instead (its flows keep that from being deleted, see `DELETE`
  below).
- `GET /api/blueprints/read?domain&path` → `{ summary, checked, fileHash }`: `fileHash` is a hash of the
  file as HA hands it back (null when HomeAce cannot read it; an own blueprint's draft keeps it, see
  `/own/plan`); `checked` is `{ isOk: true, recipe,
  text, actions, looks }` or `{ isOk: false, problems }` (the gate's codes, core `GATE_PROBLEM`). Read through
  `blueprint/substitute` with markers. `404 BLUEPRINT_NOT_FOUND` when HA does not list it.
- `GET /api/blueprints/users?domain&path` → entity IDs of the automations or scripts made from it, as HA
  answers (`search/related`): **without flows disabled in HA** (HA never sets them up) and without those
  standing still. Not for a place the user sees: the list (`users` of `GET /api/blueprints`), "Benutzt von",
  the save dialog and the delete guard count them (`usersOn`; 0.17.3, Fund 85 b; kept so on purpose, owner
  22.12., Session 144 Punkt 6 b). The app itself does not call it.
- `POST /api/blueprints/check` `{ text }` (at most 1 MB) checks a text from a file, a link the browser
  fetched, or pasted; nothing is saved. → `{ isOk: true, recipe, text, actions, looks,
  suggestedPath, exists }` or `{ isOk: false, problems: [{ code, path, params? }] }` (200 both: refusing is an
  answer). `params` of reader problems: `line`, `column`, never the text. `suggestedPath` is free;
  `exists` says the first proposal was taken; then `existingPath` names it (for "Ersetzen", asked first),
  with `existingSourceUrl` ("" when it names none) and `existingLooks` (null when unreadable).
  `reservedFolder` (`homeassistant` / `homeace`): the author names Home Assistant's folder or the
  one of own blueprints, so `suggestedPath` is in `imported/`. `text`: `{ name, description, author,
  cut? }` as plain text; `cut` `{ count, before, after }` only when names or descriptions lost a real
  HTML tag (core `cutTextsOf`, `stripTags`). `actions`: `{ actions: [{ action, source, isPowerful,
  count, paths, inputs }], hiddenCount }`, what the blueprint calls (`source` `fixed` / `template` /
  `input` / `steps`; `paths` in `recipe.flow`, `inputs` whose default calls it), written powerful
  names first, all templates as one entry (core `flowActions`). `looks`: the lines of "Schau drauf"
  (`[{ kind, action?, isFromInternet? }]`, core `haveALook`). `429 BLUEPRINT_BUSY` while two texts
  from outside are checked; own recipes and reading installed blueprints each have places of their own.
- `POST /api/blueprints/yaml-value` `{ text }` (at most 32 KB) reads a value typed as YAML for an
  input without a field of its own (selector `object` and the like), in the same worker as a text from
  outside; nothing is saved. → `{ isOk: true, value }` (the plain JSON HA would read; an empty text is
  `null`) or `{ isOk: false, problems: [{ code, path, params? }] }` (200 both): `tooLarge`,
  `unreadable` / `duplicateKey` / `keyNotText` (`1` beside `"1"`) with `line` and `column`, `forbiddenTag` (every tag, also `!input`),
  `wrongType` (a date and the like), `limit` (deeper than 20 or more than 5,000 parts), `timeout`.
  `429 BLUEPRINT_BUSY` shares the lane of texts from outside. Saving checks the value again.
- `POST /api/blueprints/import` `{ text, path, allowOverride?, allowStill?, sourceUrl? }` checks the text again and
  saves what HomeAce writes from it (`BLUEPRINT_SAVED`) → the list row. `path`: one folder and a file,
  `[a-z0-9_-]`, `.yaml`, never `homeace/` or `homeassistant/` (`400 BLUEPRINT_PATH_INVALID`); `sourceUrl` http(s),
  without user name or password, no lone surrogates (`400`). The server cuts query and fragment itself
  (`core/blueprints/import/sourceUrl.ts`), also from the `source_url` inside the text, so no token reaches HA.
  `422 BLUEPRINT_REFUSED` with `data.problems`, `409 BLUEPRINT_EXISTS` without `allowOverride`,
  `422 BLUEPRINT_INVALID` (`params.reason`, HA's own refusal as plain text). With `allowOverride` it asks
  HA about the automations on the file first, like `/import/plan` (0.17.3, Fund 82): one that would stand
  still and is not in `allowStill` (entity IDs, at most 1,000) refuses the whole replace with
  `409 BLUEPRINT_REPLACE_STILL` (`params.entityId`); `503 BLUEPRINT_NOT_CHECKED` when HA does not answer.
- `POST /api/blueprints/import/plan` `{ text, path }` →
  `[{ entityId, missing, refusal, why?, lostAsks?, unused?, isOldUnread? }]`:
  what replacing the blueprint at `path` with this text does to each automation on it (0.17.3, Fund 82).
  `missing`: required inputs of the new text it has no value for (by key); `refusal`: HA's reason it would
  not load it (`validate_config` and HomeAce's own rules, `why` as in `/own/plan`), else `null`. `lostAsks`
  (`[{ key, ids }]`, as in `/own/plan`): places whose own steps ask for a trigger ID the blueprint at `path`
  has now and the new text lacks; HA loads such an automation, so it is a hint and never needs
  `allowStill`. `unused` (`[{ key, name, isPlace }]`): own values for inputs the new text no longer has
  (gone or under another key), with the name the blueprint at `path` gives them now (the key when
  HomeAce cannot read that file); `isPlace` for a place for own steps, which never run again. Empty
  values are left out; a hint like `lostAsks`. `isOldUnread: true` when HomeAce cannot read the
  blueprint at `path` as it is now: `lostAsks` is never there then and `isPlace` always false, because
  nobody knows; the dialog says that in the row and shows `unused` as a warning (0.17.3). The automations are everyone on the file
  (`usersOnFile`), also those that stand still or are disabled in HA, which HA does not name as users. `[]` when nothing is at `path`. Saves nothing;
  `422 BLUEPRINT_REFUSED`, `503 BLUEPRINT_NOT_CHECKED`.
- `DELETE /api/blueprints?domain&path` (`BLUEPRINT_DELETED`); `409 BLUEPRINT_IN_USE` while an automation
  or script uses it, `404 BLUEPRINT_NOT_FOUND`. An own file (`homeace/…`) goes through its versions: a
  frozen copy keeps its version in the list (without a file, "Datei entfernen"); the main file takes
  its frozen copies `<name>_vN.yaml` and its versions along (small footprint). It is refused as a
  whole, before anything is deleted, while anything runs on the main file or on any copy:
  `409 BLUEPRINT_IN_USE` with `params.path` and `params.count` (how many use them together). The app
  shows the same reason before the click. Automations standing still on one of these files that was deleted outside HomeAce
  (check-up "Steht still", reason `missing`) count too, and the app greys "Löschen" out for them:
  deleting would drop the recipe they could be
  written again from (review 16.12., finding 18). A frozen copy already gone is removed from its
  version without an error, unless automations stand still on it: then the copy alone is refused
  the same way (`409 BLUEPRINT_IN_USE`), and `GET own/versions` lists them as its `users`, so the
  app does not offer "Datei entfernen" (counter-review G4).
- `POST /api/blueprints/flows` `{ domain, path, name, icon?, categoryPath?, areaId?, labelIds?, values,
  isOn? }` makes an automation or script from an installed blueprint (`FLOW_CREATED`, 201) →
  `{ entityId, warnings, isPlaced, isLeftOn }` (`isPlaced`: icon, area and labels were set).
  `areaId` and `labelIds` are IDs of HA's registry as for `PATCH /api/entries/:entityId` (`REGISTRY_ID`,
  else `400 VALIDATION_FAILED`, 0.18.0), at most 50 labels (`400 TOO_MANY_LABELS`).
  `isOn: false` ("Gleich einschalten" off) switches a new automation off in the same request, like a
  duplicate; scripts ignore it. `isLeftOn`: HA did not switch it off, it runs. `values`: input key → value; only the blueprint's inputs, plain JSON, no `!input` key,
  at most 20 deep and 5,000 parts (`400 BLUEPRINT_VALUES_INVALID`, `params.input` and one problem
  `unknownInput` / `notPlain` / `limit` / `notSteps`; changing values keeps one HA already has for an
  input the blueprint no longer has, unchanged, 0.18). A place for own steps (selector `action`,
  `condition`, `trigger`) takes one step or a list of steps, each a mapping (`notSteps` otherwise); for
  conditions also a formula as a plain text (`"{{ … }}"`).
  Empty values are left out, so HA takes the default. The descriptions of the steps in a place are
  checked as for `PUT /api/editor/flows` (`400 VALIDATION_FAILED`, field `values.<key>.<path>.alias`);
  one the blueprint gives as default stays (`requirePlaceDescriptions` in `editor/descriptions.ts`,
  review 16.12., finding 11; also for a place named like a step's field, `data`, `target` …,
  counter-review G12).
  A required value missing: `422 BLUEPRINT_VALUES_MISSING`, one problem `missing` per input. A value
  that does not fit (a lamp as motion sensor, out of range) only warns: `warnings: [{ key, problems }]`
  (core `VALUE_PROBLEM`). `isPlaced` is `false` when HA refused area or labels; the flow stays.
  `422 BLUEPRINT_REFUSED` for a blueprint HomeAce cannot read as a recipe. When HA refuses the new
  flow and the blueprint's `min_version` is above HA's version (`get_config`, core `needsNewerHa`):
  `422 BLUEPRINT_NEEDS_NEWER_HA` with `params.minVersion` and `params.haVersion`; else, when a step of
  the blueprint is not filled in, `422 BLUEPRINT_VERSION_UNFINISHED` (`params.name`, `params.step`:
  the kind, `params.section`; `BLUEPRINT_FOREIGN_UNFINISHED` for a blueprint not under `homeace/`,
  which cannot be filled in in HomeAce, 0.17.3, Fund 83);
  else `400 FLOW_INVALID` with HA's reason for the filled-in flow instead of "… at 'use_blueprint'"
  (0.17.2, Fund 74). The same for `PUT …/flows/:entityId`, `…/move` and `…/adopt`. Any other error
  stays as it was.
  `422 BLUEPRINT_VALUE_FIXED_ONLY` (`params.name`, the ingredient) when a value takes a helper's state
  and a trigger of the blueprint reads it: HA would save it and never set up the triggers (0.17.2,
  Fund 77; `fixedOnlyOf` in `trigger-variables.ts`). Also for `PUT …/flows/:entityId`, `…/move` and
  `…/adopt`.
  `422 BLUEPRINT_RUN_MAX_INVALID` / `BLUEPRINT_RUN_MODE_INVALID` (`params.name`, the ingredient or the
  blueprint; `params.value`) when the filled-in `max` is no whole number from 2 or `mode` none of
  single, restart, queued, parallel: HA would save it and not load it (0.17.3, Fund 79;
  `run-settings.ts`). The same four ways.
  `422 BLUEPRINT_RUN_MAX_EXCEEDED_INVALID`, `BLUEPRINT_TRACE_INVALID`, `BLUEPRINT_INITIAL_STATE_INVALID`,
  `BLUEPRINT_ICON_INVALID`, `BLUEPRINT_FIELDS_INVALID` (same params; `value` with the place below the
  key in front, "stored_traces: -1") for the other keys beside the steps HA does not take (0.17.3,
  Fund 93; `beside-settings.ts`). The same four ways.
- `POST /api/blueprints/flows/running` `{ entityIds }` (at most 1,000) → the entity IDs in a run right
  now (HA's `current`; a script also while `on`). Saving one ends that run, so the app says so before.
- `GET /api/blueprints/flows/:entityId/values` → `{ domain, path, values }` as stored;
  `400 BLUEPRINT_NOT_USED` for a flow of its own.
- `PUT /api/blueprints/flows/:entityId/values` `{ values, base? }` replaces all values (A4,
  `BLUEPRINT_VALUES_SAVED`) → `{ warnings, path, version }`: `path` the blueprint file the values
  landed on, `version` its number in the own blueprint's history (null on one not own or with no
  history; 0.17.3, Fund 81); checked like `POST`; a description the stored values
  already have stays as it is. The rest of the stored flow stays, own
  keys too. HA reloads the flow, which ends a run in progress: the app says so before.
  `base` (0.17.3, Fund 65, optional): GET's `values` the edits started from. When HA's stored values
  differ (key order aside), `409 FLOW_CHANGED_IN_HA` (`params.entityId`) and nothing is written;
  saving again with HA's current values as `base` overwrites on purpose. Without `base` the save
  overwrites, as before.
- `POST /api/blueprints/own` `{ recipe, note?, fromEntityId? }` saves a recipe as an own blueprint (`BLUEPRINT_SAVED`, 201)
  → the list row and `fileHash` (as under `/own/versions`). The recipe goes through the same check in the worker as a file; an
  ingredient a trigger's formula reads is bridged in `trigger_variables` first, as the browser does (0.17.3, Fund 92; also
  for `/own/plan` and `PUT /own`); the path is
  `homeace/<name>.yaml` or the first free `<name>_2.yaml` …, never over another file (frozen copies
  on record count as taken). Version 1. `note`: plain text, at most 500 characters. `fromEntityId`:
  the automation or script it was made from (same domain, else `400 VALIDATION_FAILED`), kept with
  its versions; only that one may be switched onto it. The recipe's `sourceUrl` (card "Identität")
  must be empty or an `http://` or `https://` link, else `400 VALIDATION_FAILED` on
  `recipe.sourceUrl`; user, password, query and fragment are cut when the recipe is read
  (`storedSourceUrl`); the same for `PUT` and `/own/plan` below. Block
  descriptions in `recipe.flow` are checked as for `PUT /api/editor/flows` (`recipe.flow.<path>.alias`);
  those of the `fromEntityId` automation stay as they are (`PUT`: those of every version and of the
  main file). `422 BLUEPRINT_UNFINISHED` (`params.step`: the kind, "template"; `params.section`)
  when a step lacks what HA cannot do without (0.17.2, Fund 73; `core/blueprints/recipe/unfinished.ts`);
  the same for `PUT`. `422 BLUEPRINT_TRIGGER_NAME_UNKNOWN` (`params.name`, `params.step`: the
  trigger's kind; `params.section`) when a trigger's formula reads a name HA does not know when it
  triggers, where it fails whatever the home's state (0.17.3, Fund 86 and 101); the same for `PUT`.
  HA silent: nothing is held back for it.
- `POST /api/blueprints/own/names` `{ recipe }` → `{ unknownName, nameHints }` (200): what the names
  in the trigger formulas of a new own blueprint mean before it is saved (0.17.3, Fund 86), as
  `/own/plan` answers them for one in HA. `unknownName` (`{ name, path, kind }` or `null`) is what
  `POST …/own` would refuse with `422 BLUEPRINT_TRIGGER_NAME_UNKNOWN`; `nameHints`
  (`[{ name, path, kind, fails }]`) never stop saving. Same worker check and bridges as saving
  (`422 BLUEPRINT_REFUSED`); HA silent answers nothing found. Nothing is saved.
- `GET /api/blueprints/own/versions?domain&path` → `{ domain, path, versions: [{ number, at, note, user?,
  source?, isTimeUnknown?, path, users }], isTrimmedForSize, isRebuilt, foreignCopies, fileHash }`, oldest first. `fileHash`: the main file as HomeAce
  wrote it last, `null` when HA could not hand it back right after (0.17.1); a draft that goes on after
  `PUT` or `POST …/own` stands on it. `source: "outside"` marks the state of a
  main file changed outside HomeAce (kept before the next save); `isTrimmedForSize` is true once
  older versions dropped out because all together grew too large; `isRebuilt` is true for a history
  built from the frozen copies found in HA (0.17.3, Fund 118: another app such as the Preview keeps
  the older ones); `isTimeUnknown: true` marks a version of such a built history, and version 1 of a
  file this app sees first without copies, and a `source: "outside"` version (0.17.3, Fund 119):
  when it was saved is not known to this app (HA gives no file dates), its `at` is the moment of
  building and only keeps the order, the tab "Versionen" shows "Zeit unbekannt"; saves in this app never
  carry it; `foreignCopies` (`[{ number, path }]`, oldest first) are the frozen copies of this
  blueprint found in HA that its history here does not hold, the ones the list marks `isForeign`
  (another app froze them; read only, the tab "Versionen" names them; one more HA list call, empty
  when HA does not list the files now). `path` is the file in HA that holds the version (the main file for
  the newest, its frozen copy, or `null`), `users` the entity IDs running on it. An own blueprint made
  elsewhere starts with its content as version 1 (`isTimeUnknown: true`; one made by `POST …/own` has
  its real time), **written on this first read** (see the note below). `400 BLUEPRINT_PATH_INVALID` outside `homeace/` or
  for a frozen copy, also one found by its file without a history (Fund 118).
- `GET /api/blueprints/own/version?domain&path&number` → the recipe of that version (comparing,
  bringing back as a draft). `404 VERSION_NOT_FOUND`.
- `POST /api/blueprints/own/plan` `{ domain, path, recipe, note?, checkFlows? }` → `{ rows, next, outside, dropping,
  unchanged, current, currentRecipe, fileHash, isUnreadable }`.
  `unchanged` (0.17.3, Fund 3): the newest version's number when saving this recipe and note with nobody in
  `stayOn` adds no version (the same rule as `PUT` below, "The same save again"); then `next` is that number,
  `outside` null and `dropping` empty. Null for a change to save.
  `rows`: `[{ entityId, missing, unused }]` for each automation on the main file: required ingredients
  of the new version it has no value for (it would stand still), and own values the new version no
  longer has (they lose their effect). With `checkFlows: true` (the dialog, not while typing) HA is asked
  about each one (0.17.2, Fund 74), and a row has `refusal` (HA's reason it would not load it on the new
  version, else `null`), `stuck` (HA's reason it does not load it on the version so far, else `null`:
  it stands still and goes along) and, when HomeAce found the refusal itself, `why`
  (see below). Asked or not, a row has `unknownKinds` when the script's `fields` hold a kind of
  selector HA 2026.12 does not know (`["nope"]`, 0.17.3, Fund 93): said in the row, never refused;
  missing when none. `why`
  (`{ kind: "fixedOnly", name, reason }` or `{ kind: "runSetting", setting, value, name }`, 0.17.3,
  Fund 79) so the dialog says it in its words; `503 BLUEPRINT_NOT_CHECKED` when HA does not answer. `next`: the number the new version gets. `outside`: the number
  the file state gets when the main file was changed outside HomeAce since HomeAce last wrote it
  (compared by a hash of what HA hands back), else `null`. `dropping`: the versions that drop out
  because all versions together would grow too large (16 MB; 400 kB in the demo); never the newest,
  the one so far or one with a frozen copy. `note` counts towards that size. `current`: the version
  the main file holds now (`outside`, else the newest saved; automations that stay keep it),
  `currentRecipe` its recipe, `fileHash` the file's hash now (as `/read` hands it out): a draft read
  at another hash is based on an older state (0.17.0, R36-1/2). `isUnreadable`: the main file was
  changed outside HomeAce so that HA or the gate refuses it; it cannot be kept as a version, and saving
  overwrites it (review 16.12., finding 16). `unknownName`: `{ name, path, kind }` when a trigger's
  formula reads a name HA does not know there where it fails whatever the home's state (0.17.3, Fund
  86 and 101; `PUT` would refuse it), else `null`; `nameHints`: `[{ name, path, kind, fails }]`, the
  other names HA does not know there (counted as empty, or failing only in some states), said, never
  refused. Asked also while typing, only when a formula reads such a name. A row has `lostAsks`
  (`[{ key, ids }]`, 0.17.3, Session 140) when own steps in a place ask for an ID a trigger of the
  version so far has and no trigger of the new one (they run now and never after), read as in
  `/own/asks`; missing when there is none. Saves nothing.
- `GET /api/blueprints/own/asks?domain&path` → `[{ entityId, places: [{ key, ids, readsAny? }] }]` (0.17.3,
  Session 140): the automations on the main file whose places for own conditions and actions ask for
  trigger IDs, by the ingredient's key, read from their stored values against the newest saved version.
  `ids`: what an "Ausgelöst durch" asks for (also in "Je nachdem" and "Wenn") and the quoted texts of a
  formula that reads `trigger.id`; `readsAny`: a formula there reads the ID without naming one. An ID
  a trigger in the automation's own trigger place has is left out; automations that ask for nothing,
  and one that cannot be read, are left out. At most 50 IDs per place, 255 characters each, 20 000
  nodes and 64 levels per value. `[]` while the blueprint has no history. `400 BLUEPRINT_PATH_INVALID`
  outside `homeace/` or for a frozen copy. Saves nothing.
- `GET /api/blueprints/own/behind?domain&path` → `[{ entityId, number, missing, unused, refusal, why? }]`
  for each automation on an older version (a frozen copy): the version it runs on, and, against the
  newest, the same `missing` / `unused` as `/own/plan`. `refusal`: why its triggers would never be set
  up there (a trigger reads a helper's formula, 0.17.2, Fund 77) or HA would not take its `mode` /
  `max` (0.17.3, Fund 79), with `why` as in `/own/plan`, else null; HA is not asked. `unknownKinds`
  as in `/own/plan`. `lostAsks` as in `/own/plan`, with the version it runs on as the version so far
  and the newest as the new one, whichever way that goes (a newest that brought back an older state
  too; 0.17.3, Session 140 continued); missing when there is none. Saves no blueprint.
- **A version file that cannot be read** (empty, cut off, no gzip, no history of this blueprint
  inside): every call that needs the history (`/own/versions`, `/own/version`, `/own/behind`,
  `/own/plan`, `PUT /own`, moving, adopting, deleting, and a frozen copy of it that would get a
  history of its own) answers `409 BLUEPRINT_VERSIONS_BROKEN` with `params.file` (the file's name
  in `blueprint-versions`). Nothing overwrites it (review 16.12., finding 6 v2).
- `POST /api/blueprints/own/versions/restart` `{ domain, path }` ("Versionsgeschichte neu beginnen")
  keeps an unreadable version file aside as `<name>.broken-<YYYY-MM-DD>` (`-2`, `-3` … on the same
  day), never deletes it; the next call starts a new history from the main file as it is (built
  from the old history's frozen copies still in HA, if any, like a main file without a history;
  Fund 118)
  (`BLUEPRINT_VERSIONS_RESTARTED`) → `{ keptAs }`, `null` when the history could be read or was not
  there (nothing changes; always in the demo; the app then says "Nichts zu tun: Die
  Versionsgeschichte wurde schon neu begonnen."). A frozen copy names the broken history of its main
  file (counter-review G5). The file name comes from the repository, never from
  the request; `400 BLUEPRINT_PATH_INVALID` for a path outside `homeace/` or with `..`. Any own path
  is taken, also one made outside HomeAce with other characters (`homeace/My.Blueprint.yaml`):
  the history's file name is the encoded path (counter-review G11).
- **Note: these three GETs can write.** `/own/versions`, `/own/version` and `/own/behind` read the
  version history of an own main file (`requireMainHistory`). An own blueprint without one (made
  outside HomeAce, or before HomeAce kept versions) gets its history file on the first such call,
  with the current content as version 1, or built from its frozen copies found in HA (Fund 118, the
  main file numbered after the highest copy, `isRebuilt`); a history wrongly begun for a copy, or one
  begun by itself that copies now belong to, is kept aside as `<name>.orphan-<YYYY-MM-DD>`. Nothing
  in HA changes. Known and kept on purpose for 0.17
  (review 0.17, point 9b); building it in memory until the first save is a later clean-up.
- `PUT /api/blueprints/own` `{ domain, path, recipe, note?, stayOn, allowDrop?, allowUnreadable?, language? }` saves the
  next version (`BLUEPRINT_VERSION_SAVED`) → the versions. A main file changed outside HomeAce is
  first kept as a version of its own (`source: "outside"`). `stayOn`: entity IDs that keep the version
  so far (that outside state, if there was one): its frozen copy `<name>_vN.yaml` ("… (Version N)", a
  note in `language` above the description) is written once, they move onto it, then the main file is
  overwritten. `allowDrop`: the `dropping` of `/own/plan`, at most 100 numbers; saving drops exactly
  those. `409 BLUEPRINT_VERSIONS_DROP_CHANGED` (`params.numbers`) before anything is written when it
  would drop another one (the app plans again and asks). `400 BLUEPRINT_NOT_USED` for an entity that
  does not run on it, `409 BLUEPRINT_ON_OTHER_VERSION` (`params.entityId`) when it runs on a copy of
  this blueprint now (moved by a save in another window; the app plans again). `409 BLUEPRINT_GOES_ALONG_MISSING` (`params.entityId`, `params.names`: the
  missing ingredients by name) before anything is written when an automation on the main file that is
  not in `stayOn` (it would go along) has no value for a required ingredient of the new version, e.g.
  one moved onto the main file in a second tab after the dialog was read. `409
  BLUEPRINT_GOES_ALONG_REFUSED` (`params.entityId`, `params.reason`) before anything is written when HA
  would not load one that goes along with its values (WS `validate_config`, 0.17.2, Fund 74); one that
  stands still already goes along whatever the new version makes of it, and cannot stay: `409
  BLUEPRINT_CANNOT_STAY` (the same `params`). `503 BLUEPRINT_NOT_CHECKED` when HA does not answer.
  `409 BLUEPRINT_SWITCH_REFUSED` (the same `params`) when HA refuses to move one in `stayOn` onto the
  frozen copy after all: those moved before it are moved back and a copy written for it is deleted.
  `409 BLUEPRINT_OUTSIDE_UNREADABLE`
  before anything is written when the main file is unreadable (`isUnreadable` of `/own/plan`) and
  `allowUnreadable` is not true: the app sends it only after the plan's notice was shown.
  Every automation in `stayOn` is read first; one HomeAce cannot move (`400 FLOW_NOT_EDITABLE`, a YAML
  package) refuses the whole save before anything is written.
  The same save again (0.17.3): when recipe and note are those of the newest version, the main file
  still has the hash HomeAce read back after writing it and `stayOn` is empty, nothing is written
  and no version is added; the answer is the same `BLUEPRINT_VERSION_SAVED` with the versions as
  they are and `unchanged` (the newest version's number; null on every save that adds one, Fund 3)
  ([blueprints.md](features/blueprints.md), "A save that stops halfway").
- `POST /api/blueprints/flows/:entityId/move` `{ number, values, base? }` puts an automation on an own blueprint
  onto a newer version (`BLUEPRINT_MOVED`) → `{ warnings, unusedCopy }`. Values are checked like
  `POST /api/blueprints/flows`, the descriptions of own steps in a place too (a description its stored
  values have stays; review 16.12., finding 11); `unusedCopy` names the frozen copy it left when nothing uses it any
  more (the app offers to remove it). `400 BLUEPRINT_VERSION_INVALID` for the same or an older
  version, or one no file holds. `base` as for `PUT …/values` (0.17.3, rest of Fund 65: "Wert eintragen …"):
  HA has other values than the edits started from → `409 FLOW_CHANGED_IN_HA`, nothing moved.
- `POST /api/blueprints/own/copy` `{ domain, path, number, language? }` writes the frozen copy of version
  `number` of the main file `path` again from the stored version ("Rückgängig" after "Datei
  entfernen") → `{ path }` (`BLUEPRINT_COPY_RESTORED`), under its old name when that is free; nothing
  is moved onto it. A version that still has its file answers that path. `400 BLUEPRINT_PATH_INVALID`
  for a path outside `homeace/` or a frozen copy, `400 BLUEPRINT_VERSION_INVALID` for the newest
  version (the main file holds it), `404 VERSION_NOT_FOUND`.
- `POST /api/blueprints/flows/:entityId/adopt` `{ domain, path, values, allowDifferent? }` puts a plain
  automation or script onto the main file of an own blueprint ("Automation auf die Blueprint
  umstellen", after "Blueprint daraus machen") → `{ warnings, isSame }` (`BLUEPRINT_ADOPTED`). Values
  are checked like `POST /api/blueprints/flows`, the descriptions of own steps in a place too (one the
  flow already has stays; finding 11); then what the blueprint makes with them is compared
  with the flow as it is (`core/blueprints/recipe/adopt.ts`, without id, alias, description). A different
  flow is refused with `409 BLUEPRINT_ADOPT_DIFFERS` unless `allowDifferent` is true. The state
  before is kept as a version; id, alias and description stay, area, labels and folder live in HA's
  registries; saved three times like a move. `400 BLUEPRINT_ALREADY_USED` for a flow already on a
  blueprint, `400 BLUEPRINT_PATH_INVALID` for a file outside `homeace/`, a frozen copy or another
  domain, `400 BLUEPRINT_ADOPT_NOT_ORIGIN` for another flow than the `fromEntityId` it was made
  from (one made outside HomeAce or before 0.17.0 names none, so none), `422 BLUEPRINT_VALUES_MISSING`.

## Login with Home Assistant (own container): /api/auth

Only with `HOMEACE_URL` ([features/docker-login.md](features/docker-login.md)); otherwise, as inside HA,
every route answers `404 NOT_FOUND`. The session guard lets exactly these routes through (in
any letter case, as Express routes them); every other spelling of `/api` needs a session.

- `POST /api/auth/login` (only with `Origin` = HOMEACE_URL's, `Cache-Control: no-store`) → `{ url }`:
  HA's login page (`HA_PUBLIC_URL/auth/authorize`) with a fresh `state`; sets the cookie
  `homeace_login_<16 characters of the state's hash>` (HttpOnly, SameSite lax, 10 min; one per start).
  Too many open or recent starts → `url` is `HOMEACE_URL?login=busy`, no cookie. Another `Origin` or
  none → `403` with a plain text, nothing started (a foreign one already at own-address-guard).
- `GET /api/auth/login` (a link, a bookmark, another page's image) → `302` to `HOMEACE_URL`, nothing
  started.
- `GET /api/auth/callback?code&state` (HA sends the browser here) → `302` to
  `HOMEACE_URL#login-code=<one-time code>` with the cookie `homeace_session_…` (HttpOnly, SameSite
  strict, 7 days), or to `HOMEACE_URL?login=<problem>`:
  `expired` (no or unknown state, other browser), `not-admin`, `failed` (HA refused the code or could
  not be reached, or its answer was unreadable). Never another address. Reads and clears only the
  login cookie of its own `state`; a session the browser's cookie still named ends.
- `POST /api/auth/session` `{ code }` (cookie, only with `Origin` = HOMEACE_URL's, `Cache-Control:
  no-store`) → `{ userId, userName, key }`; the page sends `key` as header `x-homeace-session` on every
  request. The only answer that carries the key: the code counts once, for 60 seconds and only with the
  cookie of its own session, else `401 AUTH_REQUIRED`. Another `Origin` or none → `403` as above.
- `GET /api/auth/session` (cookie and header, `Cache-Control: no-store`) → `{ userId, userName }`, never
  the key. `401 AUTH_REQUIRED` without a session or with a wrong key; `401 AUTH_KEY_MISSING` when the
  cookie's session lives but no key came (the browser did not keep it). A session ends 7 days after the
  login, however much it is used.
- `POST /api/auth/logout` (cookie and header) → `{ areScenesBack }`; puts back what the scene trials of
  this login switched (3 s at most; `false`: HA did not do it, those devices stay as they are), then ends
  the session and its login at HA and clears the cookie. `401 AUTH_REQUIRED` when the halves do not match.
