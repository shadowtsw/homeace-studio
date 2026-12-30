# Scenes

The "Zustände" tab of scenes. It edits what a scene sets per device **without switching anything**. The
values go straight into `scenes.yaml` through HA's config API. HA's own editor switches the devices
("photographs" them) instead. "Vorschau" and per-device "Ausprobieren" switch on purpose and restore
afterwards.

## Where what lives

| What | File |
| --- | --- |
| Tab: device rows, preview bar, device picker, save footer (teleported) | `frontend/src/components/scenes/SceneEditorView.vue` |
| Load, draft (kept in `draftsStore`), saved vs. edited, take over what HA saved | `frontend/src/composables/scenes/useSceneDraft.ts` |
| Editing: take current state, add, remove, save, discard; wires preview, automatic saving and drop; switching scenes and leaving | `frontend/src/composables/scenes/useSceneEditor.ts` |
| "+ Gerät hinzufügen": picker placed within the window, `SCENE_DOMAINS` | `frontend/src/components/scenes/SceneDevicePicker.vue` |
| "Vorschau", "Ausprobieren", live edits, restore on leaving and closing the page | `frontend/src/composables/scenes/useScenePreview.ts` |
| Reaches the open editor's trial on `pagehide` and when another user logs in | `frontend/src/services/sceneTrial.ts` |
| Automatic saving and "Alles rückgängig" | `frontend/src/composables/scenes/useSceneAutoSave.ts` |
| Dropping a plain entity from the list onto the devices | `frontend/src/composables/scenes/useSceneEntityDrop.ts`, what fits: `sceneMisfit` in `utils/flow/entityBlocks.ts` |
| Controls of one device (on/off, brightness, white tone, color, position, temperature, …); its entity ID after "Jetzt: …" with "Technische Details" or when another active entity has its full name (0.17.3, `isDoubleName`, asked by `SceneEditorView`) | `frontend/src/components/scenes/SceneDeviceRow.vue`; lights in `SceneLightControls.vue`, the ⋮ menu in `SceneRowMenu.vue`, shared row styles in `sceneRowLines.css`, texts in `composables/texts/useSceneTexts.ts` |
| HA attributes ↔ controls, light capabilities, presets, "extras" the editor cannot show | `frontend/src/utils/sceneValues/` (`controls.ts`: `readControls`, `writeControls`, `lightCaps`; `extras.ts`: `extrasOf`; `lightTones.ts`: presets and tones; `climate.ts`) |
| API calls, `sendBeacon` / `keepalive` restore | `frontend/src/services/scenesService.ts` |
| Endpoints `/api/scenes` | `backend/src/scenes/scenes.controller.ts` |
| "Neu" → "Szene": empty scene, folder, wait for HA's entity | `backend/src/scenes/scene-create.service.ts`; dialog `frontend/src/components/flow/NewFlowDialog.vue` (shared with automations and scripts) |
| Read, save | `backend/src/scenes/scenes.service.ts` |
| Preview, restore: how each device was before, one after the other per device, what counts as "still at what was sent" | `backend/src/scenes/trials/` (`scene-trials.service.ts`, `device-records.ts`, `device-queue.ts`, `same-scene-value.ts`; `trial-list.ts`: which login a trial belongs to) |
| HA access (storage id, REST config, `scene.apply`) | `backend/src/scenes/repositories/ha-scene.repository.ts` |

## Flow

```text
GET /api/scenes/:entityId
  scenes.yaml has it → isEditable, devices with `values` (what the scene sets) and `current` (live state)
  otherwise (package, …) → read-only, members from the state attribute `entity_id`
edit → draft, kept per entry in draftsStore (nothing switches)
Vorschau      → POST :id/preview { trialId, entities }  (backend keeps the devices' states first, then scene.apply)
Ausprobieren  → POST :id/preview { trialId, one device }
back / leave  → POST :id/restore { trialId, entityIds? } (applies the kept states, forgets them)
In HA speichern → PUT :id { entities } → REST /api/config/scene/config/<id>
automatic saving → the same PUT ~1 s after the last edit (AUTO_SAVE_DELAY_MS)
Alles rückgängig → PUT :id { the state before the first automatic save }
```

- **How it was before, per device** (0.18.0, `backend/src/scenes/trials/`, in memory only). A record per
  device, not per scene: its state before, the value sent last (also by a live edit) and the trials that
  show it. No snapshot scene is created in HA.
  - When a trial **begins** with a device that still has a record (the tab crashed, another scene or tab
    shows it), the older "before" stays while the device is still at the value sent last, may still be on
    its way there (`REPORT_MS`, covers and locks `MOVE_MS`), or is unavailable while a trial still holds
    it. Anything else was set by somebody and is the new "before"; so is the tried value itself when HA
    says the device was switched since (`last_changed`: off and on again). What a person set in HA always counts, also seconds after
    the way back: the state's `context` names a call with a user that is none of ours (`ownCalls`; not
    asked once HA left a call for the device unanswered, since its name is unknown then). A switch on the
    wall or an automation names no user; within `REPORT_MS` that looks like a late report. `showsSent` compares only what was sent, with room for rounding
    (20 % that became 21 %, a colour in another form, a fan's steps).
  - During a trial "before" never changes: what is moved by hand meanwhile goes back too, as always.
  - A device without a usable state (unavailable, unknown) has no "before" and is left as it is. That goes
    also for one whose last trial is over, right after the way back too: it may have been locked since,
    and nothing says so. `begin` drops the old record then, whatever its age.
  - **Two trials of one device:** it belongs to the one that sent last. The other one ending leaves it
    alone, since it shows what the second one wants. When the last sender ends, the device goes back to how
    it was before both, also if the first is still open: the backend cannot tell an open tab from a
    crashed one, and that state is right either way.
  - **One after the other per device** (`DeviceQueue`): a way back and a new preview never overlap; of
    live edits that wait for a slow device only the newest is sent.
  - A trial's way back also counts for its previews that arrive later: they switch nothing. That is what
    `trialId` is for (`Visit` in `useScenePreview`): new for every stay and after every way back, so the
    page waits for nothing. A page from before the update sends none and works as one trial per scene.
  - At most `MAX_DEVICE_RECORDS`; the device untouched longest goes first and then stays as it is.
- **Live edits during a preview** wait 250 ms (`PREVIEW_DELAY_MS`), so a dragged slider does not flood HA.
  They count from the click on, also before HA has answered (`starting`), and no longer once the way back
  began (`goingBack`): the waiting one is dropped, else it would switch the device after that (Session 273
  S1, S4). "Zurück" of one device waits for its edits on their way, because the trial goes on.
- **A preview HA answered with an error** may have switched some devices all the same. The page shows no
  preview then, but keeps which devices were sent (`switched`) and puts them back on leaving (S5).
- **Leaving restores:** changing the entry or the tab, closing the tab, another view of the entry
  ("Eigenschaften"), unmounting, and `pagehide` (via `navigator.sendBeacon`, because a normal request would
  be cancelled; in HomeAce's own container a `keepalive` fetch with the session header, see
  [docker-login.md](docker-login.md)). There, another user's login restores too before the page goes, and
  on a logout the backend does it for all tabs. A trial is no unsaved work and never asks. A page the browser brings back from
  its memory shows no preview any more.
- **Another entry before HA has answered** (Session 271 G3): every stay in a scene is a `Visit` of its own.
  Leaving puts the **left** scene back at once, also when a preview is still on its way or gets an error
  answer, because some devices may have switched; the backend keeps the order. An answer for a visit that is
  over changes neither `isPreviewing` nor `trying` of the scene shown now.
- **Saving** keeps name, icon and every other config key. Devices that left the scene lose their
  `metadata`, and new ones get `{ entity_only: true }` like HA does it.
- `scenes.yaml` allows a plain state (`light.x: "on"`), and `entitiesOf` turns it into `{ state }`.

## Rules

- **Deleting** (0.15.0-preview.3): like automations and scripts, from the detail header and the list; `ScenesService.delete` keeps the last config in the trash first ("Kürzlich gelöscht", 30 days, with its versions), then removes the scene from scenes.yaml, its extras and an emptied folder. Scenes outside scenes.yaml are refused (`SCENE_NOT_EDITABLE`).
- **Duplicating** (0.16.3): like automations and scripts (detail header, list row, right-click), through
  `POST /api/entries/:id/duplicate` → `DuplicateService` → `ScenesService.requireConfig` +
  `SceneCreateService.create(dto, copyOf)`. The copy sets the same devices with the same values, gets the
  folder, labels and area, and switches nothing. Scenes outside scenes.yaml are refused like deleting.
- **Scenes of integrations** (Hue, Zigbee …, 0.16.3): their registry platform is not `homeassistant`
  (`SCENE_PLATFORM` in `backend/src/entries/ha-page.ts`), so the entry carries `isIntegrationScene`, set by
  the entry mapper from data the list loads anyway. `canDuplicate` and `canDelete` hide "Duplizieren" and
  "Löschen" for them everywhere (detail header, list row, right-click), like for template helpers and YAML
  groups. Scenes from packages share the platform `homeassistant` and cannot be told apart without loading
  each one: there the buttons stay, and a click says the scene is not editable (decided 10.12.). Opened,
  both show `scene.readOnly`. Demo: `scene.living_room_relax` (platform `hue`).
- A new color or white tone removes **all** old color attributes of a light (`sceneValues/controls.ts`).
  Otherwise HA would get conflicting `hs_color` / `color_temp_kelvin` / `rgb_color`.
- **Password helpers** (0.18, [helpers.md](helpers.md#password-helpers)): the scene keeps the value, HA needs it.
  The editor gets it sealed: `homeace_hidden_state` stands in the place of `state`, and the server opens it again
  when saving, for the preview and "Ausprobieren" (`hidden-texts/scene-values.ts`). "Aktuellen Zustand übernehmen"
  takes the sealed value of now (`current.hiddenState`, `valueOfNow`). The same value gives the same seal, so
  "changed" and the versions' comparison still work. The keys live as long as HomeAce runs: after a restart a
  device whose seal is unchanged keeps what HA has, one changed before is refused
  (`SCENE_HIDDEN_VALUE_LOST`), and an open edit may say that the scene changed in HA. The preview and
  "Ausprobieren" write nothing into the scene, so they leave out only that device (`readableSceneEntities`); it stays
  as it is and a message names it (`leftOut`, `useSceneLeftOut.ts`), once per trial for later edits.
- **A text helper HA no longer knows** (deleted, renamed, disabled) may have been a password: its row says "verdeckt,
  Helfer nicht mehr bekannt" in the place of "gerade: …" (`isHelperGone`, `nowText` in `useSceneTexts.ts`).
- **What goes out sealed does not come in open** (0.18, `refuseOpenValues` in `hidden-texts/scene-values.ts`): a
  page still open from before the update knows no seal and would write an empty value for "Aktuellen Zustand
  übernehmen". For a hidden helper the server takes an open (or missing) `state` only when HA's scene has the same
  one, in a preview never; otherwise `400 SCENE_HIDDEN_VALUE_OPEN` ("lade die Seite neu"), nothing written or
  switched. The editor itself never sends one: it has no field to type a text helper's value. It can only meet the
  note with a scene opened before the helper became a password, until the page is reloaded.
- Attributes without a control stay in the value unchanged and are listed as extras. What opens a camera, a picture
  or an account (core `attributes/secretAttributes.ts`) is listed with "verdeckt" for its value (0.18,
  `isExtraHidden`); the scene keeps it word for word. The versions' comparison and the preview name no extras. "Aktuellen Zustand
  übernehmen" takes everything the device has right now.
- Devices offered for adding: `light`, `switch`, `cover`, `climate`, `fan`, `media_player`
  (`SCENE_DOMAINS`). Others may already be in a scene and stay as they are.
- Thermostats: the temperature shows in HA's own unit (`temperatureUnit` of the scene, from
  `get_config`; HA converts climate values into it, so °F homes see °F), in the slider and in the
  "gerade:" line (`describeSceneValue` in `utils/sceneTexts.ts`; until 0.14.1 that line said °C
  always). Numbers and percent follow the UI language (`formatNumber`, `common.percent`). The single temperature
  slider only shows where the device takes one (`hasSingleTargetTemperature`: feature bit
  `TARGET_TEMPERATURE`, and not "heat_cool" on a device with a low/high range). A stored
  `target_temp_low`/`target_temp_high` stays and is named under "Außerdem gespeichert".
- **Dropping an entity from the list** onto the device list adds it like "+ Gerät hinzufügen" (current
  state, nothing switches). One already in the scene flashes instead; sensors and measured values say
  why they cannot. Same kinds as above.
- Edits are kept per entry in `draftsStore` (`keepScene`, with the devices added in the editor), so they
  survive switching tabs and entries, show the dot in the list, and the browser asks before closing.
- **Automatic saving** ("Szenen automatisch speichern" in Settings → Bearbeiten, `settings.isSceneAutoSave`, off
  by default): saves ~1 s after the last edit, without a toast. Leaving the scene with an edit still
  waiting saves it right away (`flush`), or right after the save that still runs, so coming back waits for
  both (0.17.1). Renamed in HA meanwhile, the waiting edit is saved under the new entity ID; of a scene that is gone it
  is not saved at all, since the ID may be another scene's by now (0.18, `followInHa`). Edits made while a save runs stay in the draft and
  follow, also one that goes back to the value before (`useSceneDraft.send`, 0.17.1). A failed automatic save falls back to the normal footer for this scene.
  While HA has other values than the edits began with (`hasRemoteChange`), it never saves by itself: also back at
  the scene later, the footer says `save.remoteChanged` and waits for the click (0.18, Fund 128).
- **Pitfall: back to a scene while it saves** (0.16.3). Saving (by hand, automatic, "Alles
  rückgängig") and loading go through `frontend/src/stores/loadOrderStore.ts`: a load waits for a save of
  the same scene that runs, and asks again when one ended since it asked; else the editor would show the
  values from before it and the next save write them back. HA reads scenes.yaml on every request, so it never hands
  out an old scene after a save (measured 11.12.). Same rule as the helper settings (helpers.md). An answer for
  a scene left meanwhile changes nothing, also not `isLoading`: it once ended the loading of the next scene,
  which then showed the values of the one before for a moment.
- **Save guard** (0.17.0): saving (by hand, automatic, "Alles rückgängig") sends the values the editor
  shows as HA's (`saved`) along as `base`. When HA's differ, nothing is saved (`409 FLOW_CHANGED_IN_HA`,
  devices and values only, name and icon do not count); `useSceneDraft.showChangeInHa` loads HA's values
  quietly, the edits stay, and the footer says `save.remoteChanged` (an automatic save falls back to the
  normal footer for it). With no edits to name it ("Alles rückgängig" right after automatic saves) the
  refusal's own text shows as a toast. Saving again overwrites on purpose.
- **What a save or preview sends is checked first** (0.18.0, finding BE-17, `checkedSceneEntities` in
  `scenes/scene-entities.ts`): at most 200 devices, keys that can be entity IDs, values as objects with a
  plain `state`, copied into a fresh object. A refusal shows its own text in the normal error toast
  (`SCENE_TOO_MANY_DEVICES` says to edit larger scenes in HA). `base` has no device limit (HA's scene can
  be bigger and is saved smaller, `checkedSceneBase`). HA checks keys and `state` itself; the check is
  the second line now that the API can stand in
  the network (Docker).
- **At most 200 devices, said before the click** (0.18.0, owner 17.12., `useSceneLimit`,
  `SCENE_MAX_DEVICES` in `core/scenes/limits.ts`): at 200 "+ Gerät hinzufügen" is dimmed and a click
  says `scene.limit.reason` (`useBlockedReason`, like EntityPickButton); a new device dropped from the
  list gets the same words as its sign, one already in still lights up. A scene opened with more
  (scenes.yaml, HA's editor) shows the save line at once: `scene.limit.label` while nothing is edited,
  the note `scene.limit.note` (how many, remove devices or edit it in HA), "In HA speichern" dimmed
  with the reason (SaveFooter `blockedBy`). "Vorschau" is dimmed the same way (stopping always
  works); automatic saving waits and saves once it is 200 again. The server's refusal stays as the
  second line. "Alles rückgängig" back to more than 200 is refused by the server with its toast;
  Versionen brings such a scene back.
- **"Alles rückgängig"** goes back to how the scene was before its first automatic save
  (`draftsStore.sceneUndo`), also in HA. Only while the scene stays open: StudioView forgets it when
  another entry is selected.
  What is changed while it saves stays (0.17.3, Fund 63): it goes through `drafts.sendScene` and `showAnswer`
  like saving by hand, shows below HA's old state and is saved next (`useSceneEditor.spec.ts`).
- **On to the next scene while it saves** (0.17.3, Fund 67): an edit made during the automatic save waits as a
  draft; once the save ends and the editor shows another scene, `saveKept` in `useSceneAutoSave.ts` sends it from the
  draft, so the list loses its dot. A refusal leaves the draft (dot stays, nothing is lost) and says so with
  the scene's name (0.18, [detail.md](../ui/detail.md#save-footer)); the scene opened meanwhile goes on saving by itself.

## Recipe: support a new device kind

1. Controls in `SceneControls`, `readControls` / `writeControls` and the shown attributes in
   `sceneValues/`, plus tests in `utils/__tests__/sceneValues.spec.ts`.
2. The row UI in `SceneDeviceRow.vue` (a light control in `SceneLightControls.vue`) and texts under `scene.*` in all five locales.
3. Add the domain to `SCENE_DOMAINS` and, if it switches on/off, to the on/off list in `sceneValues/controls.ts`.
4. The demo's `scene.apply` (`backend/src/demo/fake-ha/scenes.ts`) applies state and attributes
   generically. Check that the demo home has such a device.
