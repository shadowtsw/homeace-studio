import type { Catalog } from "./catalog";

/** English texts. Placeholders like `{path}` are filled from `data.params`. */
export const CATALOG_EN: Catalog = {
  OK: "Done.",
  CREATED: "Created.",
  VALIDATION_FAILED: "The input is not valid.",
  NOT_FOUND: "Not found.",
  CONFLICT: "This conflicts with the current state.",
  REQUEST_FAILED: "The request could not be processed.",
  PAYLOAD_TOO_LARGE: "This is too large to send.",
  INTERNAL_ERROR: "An unexpected error occurred.",
  HA_TIMEOUT: "Home Assistant did not answer in time. Reload to see whether it worked anyway.",
  HA_UNREACHABLE: "Home Assistant was briefly unreachable. Please try again.",
  HA_UNREACHABLE_SAVING:
    "Home Assistant was briefly unreachable. Part of it may already be saved. Please save again.",
  HA_ANSWER_TOO_LARGE:
    "Home Assistant's answer is too large (over {maxMb} MB), so HomeAce does not open this flow. Edit it directly in Home Assistant.",
  HA_ANSWER_TOO_LARGE_GENERAL:
    "Home Assistant's answer is too large (over {maxMb} MB). HomeAce did not read it.",
  DEMO_LIMIT_REACHED:
    "This is as far as the demo goes: the demo home is full. Delete something or restart the demo. The real app has no such limit.",
  DEMO_UNAVAILABLE: "Not available in the demo.",
  AUTH_REQUIRED: "Please log in with Home Assistant.",
  AUTH_KEY_MISSING: "Your browser did not keep the login. Please log in again.",
  AUTH_HA_UNREACHABLE:
    "Home Assistant cannot be reached to confirm your login. Try again in a moment.",
  ADMIN_ONLY: "HomeAce Studio is for Home Assistant administrators only.",
  ADMIN_CHECK_WAITING: "Home Assistant is not answering right now.",
  HA_TOKEN_REFUSED:
    "Home Assistant refused HomeAce's access token (HA_TOKEN). Check the token and restart HomeAce; until then HomeAce does not ask again.",

  INVALID_VALUE: "Invalid value.",
  IS_NOT_EMPTY: "Must not be empty.",
  IS_STRING: "Must be text.",
  MIN_LENGTH: "Text is too short.",
  MAX_LENGTH: "Text is too long.",
  IS_IN: "This value is not allowed.",
  IS_OBJECT: "Invalid structure.",
  IS_BOOLEAN: "Must be yes or no.",
  IS_ARRAY: "Must be a list.",
  MATCHES: "Does not have the expected format.",

  ENTRY_NOT_FOUND: "Home Assistant has no entry {entityId}.",
  ENTRY_RENAMED: "Entity ID changed.",
  ENTRY_DUPLICATED: "Copy created.",
  ENTRY_ID_INVALID:
    '"{entityId}" does not work as an entity ID: only lowercase letters, digits and _, same domain as before.',
  ENTRY_ID_TAKEN: 'The entity ID "{entityId}" already exists.',
  ENTRY_NOT_IN_REGISTRY:
    "{entityId} comes from YAML without a unique_id and cannot be put into a category.",
  ENTRY_ID_CIRCLE:
    'The group "{name}" already names {entityId} as a member. With this ID a group would contain itself. Please choose another one.',
  ENTRY_AREA_NEEDS_NAME:
    "In Home Assistant, an area of its own needs a name of its own. Give the entry a name, or set the area on the device in Home Assistant.",
  ENTRY_AREA_NEEDS_NAME_REST_SAVED:
    "In Home Assistant, an area of its own needs a name of its own. Give the entry a name, or set the area on the device in Home Assistant. Everything else is saved.",
  ENTRY_NAME_CHARACTERS:
    "The name contains a control character, such as a tab, or half a character. Remove it and save again.",
  ENTRY_FOLDER_CHARACTERS:
    "The folder “{name}” contains a control character, such as a tab. Rename it first.",
  ENTRY_UPDATE_REFUSED: "Home Assistant did not accept this: {reason}",
  ENTITY_NOT_FOUND: "Home Assistant has no entity {entityId}.",
  ENTITY_ID_MALFORMED:
    "The address names no entity ID Home Assistant can have: only lowercase letters, digits and _ with one dot, at most 255 characters.",
  ENTITY_ENABLE_BLOCKED_DEVICE:
    "The device is disabled. As long as it is off, the entity stays off too; enable the device in Home Assistant first.",
  ENTITY_ENABLE_BLOCKED_INTEGRATION:
    "The integration is disabled. As long as it is off, the entity stays off too; enable the integration in Home Assistant first.",
  ENTITY_ENABLE_NO_EFFECT:
    "Home Assistant accepted this, but the entity is still disabled. Usually its device or integration is off.",
  ENTITY_DEVICE_CLASS_NOT_OFFERED: 'Home Assistant does not offer "{deviceClass}" for this entity.',
  ENTITY_UNIT_NOT_OFFERED: 'Home Assistant does not offer the unit "{unit}" for this entity.',
  ENTITY_PRECISION_NOT_OFFERED: "Home Assistant does not offer decimal places for this entity.",
  ENTITY_NO_DEVICE: "This entity belongs to no device.",
  ENTITY_DEVICE_AREA_SAVED: "Device area changed.",
  ENTITIES_BULK_DONE: "Done.",
  ENTITY_DEVICE_AREA_MISSING: "Say which area it should be (or none).",
  ENTRY_MOVED: "Moved.",
  ENTRY_UPDATED: "Saved.",
  ENTRY_NAMES_ALIGNED: "Names in the files aligned.",
  ENTRY_ACTION_DONE: "Done.",
  ENTRY_ACTION_UNSUPPORTED: '"{action}" does not work for {entityId}.',
  ENTRY_ALREADY_RUNNING: '"{name}" is already running and was not started again.',
  ENTRY_NOT_STARTED: '"{name}" was not started. The reason is in the Home Assistant log.',
  ENTRY_EXTRAS_SAVED: "Saved.",

  CATEGORY_PATH_INVALID: '"{path}" is not a valid category name. No level may be empty.',
  CATEGORY_NAME_TAKEN: 'The category "{path}" already exists.',
  CATEGORY_MOVE_INTO_ITSELF: "A category cannot be moved into itself.",
  CATEGORY_RENAMED: "Renamed.",
  CLEANUP_APPLIED: "Categories converted.",
  CLEANUP_IGNORED: "Will not be suggested again.",
  CLEANUP_RESTORED: "Hidden suggestions are back.",
  CLEANUP_DUPLICATE: '"{path}" is in the list more than once.',

  AREA_CREATED: "Area created.",
  AREA_UPDATED: "Area saved.",
  AREA_DELETED: "Area deleted.",
  AREA_NAME_TAKEN: 'There is already an area "{name}".',
  AREA_NOT_FOUND: "Home Assistant does not have this area (any more).",
  LABEL_CREATED: "Label created.",
  LABEL_UPDATED: "Label saved.",
  LABEL_DELETED: "Label deleted.",
  LABEL_NAME_TAKEN: "The label “{name}” already exists.",
  LABEL_NOT_FOUND: "Home Assistant does not have this label (any more).",
  TOO_MANY_LABELS: "At most {max} labels per entry.",

  FOLDER_CREATED: "Folder created.",
  FOLDER_DELETED: "Folder removed.",
  FOLDER_EXISTS: 'The folder "{path}" already exists.',
  FOLDER_NOT_FOUND: 'There is no folder "{path}".',
  FOLDER_ORDER_SAVED: "Order saved.",
  FOLDER_COLOR_SAVED: "Color saved.",

  HELPER_CREATED: "Helper created.",
  HELPER_SETTINGS_INVALID: 'The setting "{field}" is not valid.',
  HELPER_NOT_EDITABLE:
    "{entityId} cannot be set up here yet. Helpers of this kind come later; until then in Home Assistant.",
  HELPER_SETTINGS_SAVED: "Settings saved in Home Assistant.",
  HELPER_VALUE_SET: "Value set.",
  HELPER_VALUE_INVALID: "The helper does not take this value. Nothing was changed.",
  HELPER_VALUE_NOT_NOW: "This does not work for the helper right now. Nothing was changed.",
  HELPER_VALUE_NOT_TAKEN:
    "Home Assistant did not take the value. Does it match the pattern of the helper?",
  HELPER_VALUE_REFUSED: "Home Assistant did not accept this. Nothing was changed.",
  HELPER_VALUE_UNAVAILABLE:
    "Home Assistant has no value for {entityId} right now. Nothing was changed.",
  GROUP_KIND_UNKNOWN: "Home Assistant does not offer this kind of group here: {kind}.",
  GROUP_MEMBER_KIND: "{member} does not fit into this kind of group.",
  GROUP_MEMBER_MISSING: "{member} does not exist in Home Assistant.",
  GROUP_TOO_MANY_MEMBERS: "A group can have at most {max} members here.",
  GROUP_ONLY_IN_HA:
    'HomeAce Studio does not know the setting "{field}" yet. Please set up this group in Home Assistant.',
  GROUP_REFUSED: "Home Assistant did not accept the group. Nothing was changed.",
  GROUP_CONTAINS_ITSELF: "The group would contain itself: {path}.",
  GROUP_UNCHECKABLE:
    "The group {group} cannot be read right now. Without it there is no way to check whether the group contains itself, so nothing was saved.",
  SWITCH_AS_NOT_A_SWITCH:
    "{entityId} is not an enabled switch in Home Assistant. Only switches can show up as something else.",
  SWITCH_AS_ALREADY: "{entityId} already shows up as {helper}. Delete that helper first.",
  SWITCH_AS_KIND_UNKNOWN: "Home Assistant does not offer this type here: {kind}.",
  SWITCH_AS_NO_INVERT: "Home Assistant inverts the state only for cover, lock and valve.",
  SWITCH_AS_REFUSED: "Home Assistant did not create the helper. Nothing was changed.",
  TEMPLATE_KIND_UNKNOWN: "HomeAce Studio does not create this kind of template helper: {kind}.",
  TEMPLATE_ONLY_IN_HA:
    'HomeAce Studio does not know the setting "{field}" yet. Please set up this template helper in Home Assistant.',
  TEMPLATE_SETTING_LOCKED:
    'This Home Assistant version does not let the setting "{field}" change after the helper was created. Nothing was changed.',
  TEMPLATE_REFUSED: "Home Assistant did not accept the template helper. Nothing was changed.",
  SCHEDULE_SHAPE: "The week plan does not have the expected form. Nothing was changed.",
  SCHEDULE_TIME:
    "A time in the week plan is not valid: From must be before To, 24:00 only as an end. Nothing was changed.",
  SCHEDULE_OVERLAP: "Two blocks on one day overlap. Nothing was changed.",
  SCHEDULE_TOO_MANY:
    "Too many blocks on one day (at most {maxBlocks}) or extra values on one block (at most {maxData}). Nothing was changed.",
  SCHEDULE_EXTRA_INVALID:
    "The extra value “{key}” does not work like this: name only from a–z, 0–9 and _ (at most 50 characters, not next_event, editable, friendly_name, icon), value text (at most 255 characters), number or yes/no. Nothing was changed.",
  SCENE_SAVED: "Scene saved in Home Assistant.",
  SCENE_NOT_EDITABLE:
    "{entityId} cannot be edited here: the scene is not in scenes.yaml (e.g. it comes from a package).",
  SCENE_PREVIEW_SHOWN: "The devices show the scene now.",
  SCENE_RESTORED: "The devices are back to how they were.",
  SCENE_TOO_MANY_DEVICES:
    "A scene can have at most {max} devices in HomeAce Studio. Edit larger scenes in Home Assistant.",
  SCENE_VALUES_INVALID:
    "The scene has devices or values Home Assistant cannot take. Nothing was applied.",
  SCENE_HIDDEN_VALUE_LOST:
    "HomeAce Studio was restarted and no longer knows the hidden value of {entityId}. Nothing was applied; reload the page and change the scene again.",
  SCENE_HIDDEN_VALUE_OPEN:
    "The value of {entityId} is hidden, this page no longer knows it. Nothing was applied; reload the page and change the scene again.",
  HELPER_DELETED: "Helper deleted.",
  FLOW_UNSUPPORTED: "{entityId} has no flow. Only automations and scripts have one.",
  FLOW_SAVED: "Flow saved in Home Assistant.",
  FLOW_CHANGED_IN_HA:
    "{entityId} was changed in Home Assistant meanwhile. Nothing was saved; saving again overwrites that.",
  ENTRY_HANDED_ON:
    "This entity ID belongs to another entry in Home Assistant by now. Nothing was saved.",
  ENTRY_HANDED_ON_CHANGE:
    "This entity ID belongs to another entry in Home Assistant by now. Nothing was changed.",
  ENTRY_HANDED_ON_DELETE:
    "This entity ID belongs to another entry in Home Assistant by now. Nothing was deleted.",
  ENTRY_HANDED_ON_MOVE:
    "This entity ID belongs to another entry in Home Assistant by now. Nothing was moved.",
  ENTRY_HANDED_ON_DUPLICATE:
    "This entity ID belongs to another entry in Home Assistant by now. Nothing was duplicated.",
  ENTRY_HANDED_ON_RUN:
    "This entity ID belongs to another entry in Home Assistant by now. Nothing was run.",
  ENTRY_HANDED_ON_SWITCH:
    "This entity ID belongs to another entry in Home Assistant by now. Nothing was switched.",
  ENTRY_HANDED_ON_RESTORE:
    "This entity ID belongs to another entry in Home Assistant by now. Nothing was restored.",
  ENTRY_HANDED_ON_CREATE:
    "This entity ID belongs to another entry in Home Assistant by now. Nothing was created.",
  FLOW_GONE: "{entityId} no longer exists in Home Assistant.",
  FLOW_DISABLED_ELSEWHERE:
    "{entityId} is disabled in Home Assistant and is not in automations.yaml or scripts.yaml. HomeAce can only read it once it is enabled.",
  FLOW_NOT_EDITABLE:
    "{entityId} cannot be edited or deleted here. Home Assistant does not keep it in automations.yaml or scripts.yaml (e.g. it comes from a package or a blueprint).",
  NUMBER_NOT_EXACT:
    "This entry holds a very large number without quotes. HomeAce Studio could only save it rounded, so it leaves the entry unchanged. Put it in quotes in Home Assistant's YAML file.",
  FLOW_INVALID: "Home Assistant rejected the flow: {reason}",
  FLOW_CREATED: "Created in Home Assistant.",
  TRACES_KEPT: "Home Assistant now keeps the last {count} runs.",
  VERSIONS_UNSUPPORTED:
    "{entityId} has no versions: only automations, scripts and scenes that HomeAce Studio can edit are kept.",
  VERSION_NOT_FOUND: "This version no longer exists.",
  VERSION_NAMES_FULL: "{max} versions already have a name. Remove the name of another one first.",
  VERSION_SAVED: "Saved.",
  VERSION_RESTORED: "Brought back. The previous state stays in the versions.",
  VERSION_CLOSED: "Closed. The next change starts a new version.",
  VERSION_WOULD_DROP:
    "This version is older than the last {max} and would be deleted. That only happens after you confirm it.",
  BATTERY_SETTINGS_SAVED: "Saved. The battery view uses the new settings.",
  BATTERY_TYPE_SAVED: "Battery type saved.",
  BATTERY_WATCH_SAVED: "Saved.",
  BATTERY_DEVICE_NOT_FOUND: "This device has no battery or no longer exists.",
  BATTERY_NOTIFY_CREATED: "Automation created. It also runs without HomeAce.",
  BATTERY_NOTIFY_INVALID: "These settings do not fit together. Please check them again.",
  BATTERY_NOTIFY_TARGET_UNKNOWN:
    "Home Assistant does not offer this way of sending messages right now.",
  BATTERY_NOTIFY_TARGETS_SAVED:
    "The targets are saved. Only who gets the messages changed in the automation.",
  BATTERY_NOTIFY_MISSING: "The battery notification is gone. Set it up again.",
  TRASH_RESTORED: "{name} is back, created in Home Assistant again.",
  TRASH_NOT_KEPT:
    "Not deleted: HomeAce could not keep a backup for “Recently deleted”. Nothing was changed. If it should go anyway, delete it directly in Home Assistant.",
  TRASH_NOT_FOUND: "This is no longer in the trash.",
  FLOW_DELETED: "Deleted in Home Assistant.",

  MCP_SAVED: "Saved.",
  MCP_TOKEN_RENEWED: "New token created. The old one no longer works.",
  AI_PLAN_APPLIED: "Plan applied.",
  AI_PLAN_REJECTED: "Plan rejected.",
  AI_PLAN_NOT_FOUND: "This plan no longer exists.",
  AI_PLAN_CLOSED: "This plan has been decided already.",
  AI_OPERATION_FAILED: "This step did not work in Home Assistant.",

  CHECKUP_IGNORED: "Will not be reported again.",
  CHECKUP_RESTORED: "Hidden findings are back.",
  ENTITY_SORTING_SAVED: "Saved.",
  ENTITY_SORTING_MOVED: "Sorted in.",
  ENTITY_SORTING_UNDONE: "Undone.",
  ENTITY_SORTING_RUN_NOT_FOUND: "This run can no longer be undone.",
  PREFERENCES_NO_USER:
    "Settings per user only exist when HomeAce Studio is opened through Home Assistant.",
  PREFERENCE_INVALID: "The setting “{name}” has no valid value.",
  THEMES_NO_USER:
    "Own themes belong to a Home Assistant user; without signing in they stay in the browser.",
  THEME_INVALID: "This is no valid theme.",
  THEME_LIMIT_REACHED: "At most {count} own themes. Delete one to add a new one.",
  THEME_NOT_FOUND: "This theme no longer exists.",
  BLUEPRINT_NOT_FOUND: "Home Assistant does not have this blueprint (anymore).",
  BLUEPRINT_REFUSED: "HomeAce does not accept this blueprint.",
  BLUEPRINT_BUSY: "Other blueprints are being checked right now. Try again in a moment.",
  BLUEPRINT_PATH_INVALID: "“{path}” cannot be used as a file name.",
  BLUEPRINT_EXISTS: "“{path}” already exists.",
  BLUEPRINT_INVALID: "Home Assistant does not accept this blueprint: {reason}",
  BLUEPRINT_IN_USE: "“{path}” is still in use and cannot be deleted.",
  BLUEPRINT_SAVED: "Blueprint saved.",
  BLUEPRINT_DELETED: "Blueprint deleted.",
  BLUEPRINT_COPY_RESTORED: "File created again.",
  BLUEPRINT_VALUES_INVALID: "The value for “{input}” does not work like this.",
  BLUEPRINT_VALUES_MISSING: "Values this blueprint needs are still missing.",
  BLUEPRINT_NEEDS_NEWER_HA:
    "Needs a newer Home Assistant. The blueprint names Home Assistant {minVersion} as its minimum version, yours is {haVersion}. “Create in HA” works only after an update.",
  BLUEPRINT_NOT_USED: "“{entityId}” is not made from a blueprint.",
  BLUEPRINT_VALUES_SAVED: "Values saved.",
  BLUEPRINT_VERSION_INVALID: "Cannot switch to version {number}.",
  BLUEPRINT_VERSIONS_BROKEN:
    "The version file of this blueprint is damaged ({file}). The blueprint and its automations keep running; it can only be saved or deleted once you start the version history anew in the “Versions” tab.",
  BLUEPRINT_VERSIONS_RESTARTED:
    "Version history started anew. The damaged file is kept next to it.",
  BLUEPRINT_VERSION_SAVED: "New version saved.",
  BLUEPRINT_MOVED: "Switched.",
  BLUEPRINT_ADOPTED: "Switched.",
  BLUEPRINT_ADOPT_DIFFERS:
    "With the blueprint, “{entityId}” would run differently from now. Please confirm on purpose.",
  BLUEPRINT_ALREADY_USED: "“{entityId}” already runs from a blueprint.",
  BLUEPRINT_ADOPT_NOT_ORIGIN:
    "“{entityId}” cannot be switched onto this blueprint: only the automation it was made from can be.",
  BLUEPRINT_VERSIONS_DROP_CHANGED:
    "Saving would now drop other versions than announced ({numbers}). Nothing was saved; please look again and save.",
  BLUEPRINT_GOES_ALONG_MISSING:
    "“{entityId}” now runs on this blueprint and would get no value for {names} with the new version, so it would stand still. Nothing was saved; please look again and save.",
  BLUEPRINT_OUTSIDE_UNREADABLE:
    "This blueprint's file was changed outside HomeAce so that it cannot be read. Nothing was saved; please look again: saving overwrites it.",
  BLUEPRINT_ON_OTHER_VERSION:
    "“{entityId}” now runs on another version of this blueprint, for example after saving in another window. Nothing was saved; please look again and save.",
  BLUEPRINT_UNFINISHED:
    "A step of the flow is not filled in yet ({step}). Home Assistant would load no automation with it. Nothing was saved.",
  BLUEPRINT_VERSION_UNFINISHED:
    "A step of the blueprint “{name}” is not filled in yet ({step}). Until then Home Assistant loads nothing made from it. Fill it in in the blueprint and save it.",
  BLUEPRINT_FOREIGN_UNFINISHED:
    "A step of the blueprint “{name}” is not filled in yet ({step}). Until then Home Assistant loads nothing made from it. It comes from outside and cannot be changed in HomeAce: get a finished version where it comes from and replace the old one with it (“Get blueprint”).",
  BLUEPRINT_VALUE_FIXED_ONLY:
    "“{name}” needs a fixed value here: a trigger of the blueprint reads it, and Home Assistant computes no helper and no formula there. Nothing was saved.",
  BLUEPRINT_RUN_MAX_INVALID:
    "“{name}” sets the maximum number of runs to {value}. Home Assistant needs a whole number of 2 or more and does not run it like this. Nothing was saved.",
  BLUEPRINT_RUN_MODE_INVALID:
    "“{name}” sets the mode to “{value}”. Home Assistant only knows single, restart, queued and parallel and does not run it like this. Nothing was saved.",
  BLUEPRINT_RUN_MAX_EXCEEDED_INVALID:
    "“{name}” sets the message for too many runs (max_exceeded) to “{value}”. Home Assistant only knows silent, critical, fatal, error, warning, warn, info, debug and notset and does not run it like this. Nothing was saved.",
  BLUEPRINT_TRACE_INVALID:
    "“{name}” gives “{value}” for the kept runs (trace). Home Assistant only takes stored_traces there, a whole number of 0 or more, and does not run it like this. Nothing was saved.",
  BLUEPRINT_INITIAL_STATE_INVALID:
    "“{name}” sets the state when Home Assistant starts (initial_state) to “{value}”. Home Assistant needs on or off (true/false, on/off, yes/no, 1/0) and does not run it like this. Nothing was saved.",
  BLUEPRINT_ICON_INVALID:
    "“{name}” sets the icon to “{value}”. Home Assistant needs the form prefix:name without spaces, like mdi:home, and does not run it like this. Nothing was saved.",
  BLUEPRINT_FIELDS_INVALID:
    "“{name}” gives “{value}” in the script's fields. Home Assistant only takes name, description, example, default, advanced, required and a selector of exactly one kind per field and does not run it like this. Nothing was saved.",
  BLUEPRINT_TRIGGER_NAME_UNKNOWN:
    "A trigger reads “{name}” ({step}). Home Assistant does not know it when a trigger fires, so no automation from this blueprint would start. Nothing was saved.",
  BLUEPRINT_REPLACE_STILL:
    "With the new version, {entityId} would stand still, and the dialog did not say so. Nothing was replaced. Open “Replace current …” again, it will say so then.",
  BLUEPRINT_NOT_CHECKED:
    "Home Assistant did not answer, so whether the automations run with the new version could not be checked. Nothing was saved; try again in a moment.",
  BLUEPRINT_GOES_ALONG_REFUSED:
    "With the new version, “{entityId}” would stand still. Home Assistant refuses it: {reason}. Nothing was saved; please look again and save.",
  BLUEPRINT_CANNOT_STAY:
    "“{entityId}” cannot stay on the version so far. Home Assistant refuses it there: {reason}. Nothing was saved; please look again and save.",
  BLUEPRINT_SWITCH_REFUSED:
    "Home Assistant does not take “{entityId}” on the copy of the version so far: {reason}. The new version is not saved, everything goes on as before.",
  HELPER_NOT_DELETABLE:
    "{entityId} cannot be deleted here. Delete template and group helpers in Home Assistant for now.",
};
