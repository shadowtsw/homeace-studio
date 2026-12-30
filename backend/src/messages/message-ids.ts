/**
 * All message IDs the API can send in `ApiResponse.message` or in validation `fields`.
 * Every ID needs a text in each catalog (enforced by the `Catalog` type).
 */
export const MESSAGE_ID = {
  // Common IDs (see docs/api.md)
  ok: "OK",
  created: "CREATED",
  validationFailed: "VALIDATION_FAILED",
  notFound: "NOT_FOUND",
  conflict: "CONFLICT",
  requestFailed: "REQUEST_FAILED",
  payloadTooLarge: "PAYLOAD_TOO_LARGE",
  internalError: "INTERNAL_ERROR",
  haTimeout: "HA_TIMEOUT",
  /**
   * HA could not be reached or hung up before answering (503; HaUnreachableError, Fund 85 c), on a
   * route that is no save place: "… Bitte noch einmal versuchen."
   */
  haUnreachable: "HA_UNREACHABLE",
  /** The same under a route marked `@SavePlace()`: "… Bitte noch einmal speichern." (503). */
  haUnreachableSaving: "HA_UNREACHABLE_SAVING",
  /**
   * HA's answer to reading one automation or script was larger than the app reads (502, params
   * `maxMb`; HA_FLOW_ANSWER_MAX_BYTES): the text says to edit it in HA.
   */
  haAnswerTooLarge: "HA_ANSWER_TOO_LARGE",
  /** The same for any other answer (HA_ANSWER_MAX_BYTES), with a text that names no flow. */
  haAnswerTooLargeGeneral: "HA_ANSWER_TOO_LARGE_GENERAL",
  /** The invented home of the demo is full (409). */
  demoLimitReached: "DEMO_LIMIT_REACHED",
  /** Turned off in the demo app, e.g. the AI access (403). */
  demoUnavailable: "DEMO_UNAVAILABLE",
  /** HomeAce in its own container: no valid login with Home Assistant (401). */
  authRequired: "AUTH_REQUIRED",
  /** The same, but the login lives: this browser sent no key half, it did not keep it (401). */
  authKeyMissing: "AUTH_KEY_MISSING",
  /** HomeAce in its own container: HA could not be asked to confirm the login (503). */
  authHaUnreachable: "AUTH_HA_UNREACHABLE",
  /** The app inside HA opens for HA administrators only (403). */
  adminOnly: "ADMIN_ONLY",
  /** The same, but HA does not say right now who is one (503); the page asks again by itself. */
  adminCheckWaiting: "ADMIN_CHECK_WAITING",
  /** Outside HA: HA refused HA_TOKEN a short while ago, HomeAce waits before asking again (503). */
  haTokenRefused: "HA_TOKEN_REFUSED",

  // Validation constraints, used in `data.fields[].message`
  invalidValue: "INVALID_VALUE",
  isNotEmpty: "IS_NOT_EMPTY",
  isString: "IS_STRING",
  minLength: "MIN_LENGTH",
  maxLength: "MAX_LENGTH",
  isIn: "IS_IN",
  isObject: "IS_OBJECT",
  isBoolean: "IS_BOOLEAN",
  isArray: "IS_ARRAY",
  matches: "MATCHES",

  // Entries
  entryNotFound: "ENTRY_NOT_FOUND",
  entryNotInRegistry: "ENTRY_NOT_IN_REGISTRY",
  entryMoved: "ENTRY_MOVED",
  entryUpdated: "ENTRY_UPDATED",
  /** "Angleichen": the names in the files were written; data lists each entry (0.17.3). */
  entryNamesAligned: "ENTRY_NAMES_ALIGNED",
  entryActionDone: "ENTRY_ACTION_DONE",
  entryActionUnsupported: "ENTRY_ACTION_UNSUPPORTED",
  /** HA refused to start it: it runs, and its mode takes no other run (409, params `name`). */
  entryAlreadyRunning: "ENTRY_ALREADY_RUNNING",
  /** HA started nothing, e.g. because it could not load the automation (409, params `name`). */
  entryNotStarted: "ENTRY_NOT_STARTED",
  entryExtrasSaved: "ENTRY_EXTRAS_SAVED",
  entryRenamed: "ENTRY_RENAMED",
  entryDuplicated: "ENTRY_DUPLICATED",
  entryIdInvalid: "ENTRY_ID_INVALID",
  entryIdTaken: "ENTRY_ID_TAKEN",
  entryIdCircle: "ENTRY_ID_CIRCLE",
  entryAreaNeedsName: "ENTRY_AREA_NEEDS_NAME",
  entryAreaNeedsNameRestSaved: "ENTRY_AREA_NEEDS_NAME_REST_SAVED",
  /** A name with a control character or half a character pair (400, IsPlainName). */
  entryNameCharacters: "ENTRY_NAME_CHARACTERS",
  entryFolderCharacters: "ENTRY_FOLDER_CHARACTERS",
  entryUpdateRefused: "ENTRY_UPDATE_REFUSED",
  entityNotFound: "ENTITY_NOT_FOUND",
  /** An entity ID in the address that HA could not have (400, EntityIdPipe); repeats no value. */
  entityIdMalformed: "ENTITY_ID_MALFORMED",
  entityEnableBlockedDevice: "ENTITY_ENABLE_BLOCKED_DEVICE",
  entityEnableBlockedIntegration: "ENTITY_ENABLE_BLOCKED_INTEGRATION",
  entityEnableNoEffect: "ENTITY_ENABLE_NO_EFFECT",
  entityDeviceClassNotOffered: "ENTITY_DEVICE_CLASS_NOT_OFFERED",
  entityUnitNotOffered: "ENTITY_UNIT_NOT_OFFERED",
  entityPrecisionNotOffered: "ENTITY_PRECISION_NOT_OFFERED",
  entityNoDevice: "ENTITY_NO_DEVICE",
  entityDeviceAreaSaved: "ENTITY_DEVICE_AREA_SAVED",
  entitiesBulkDone: "ENTITIES_BULK_DONE",
  entityDeviceAreaMissing: "ENTITY_DEVICE_AREA_MISSING",

  // Categories
  categoryPathInvalid: "CATEGORY_PATH_INVALID",
  categoryNameTaken: "CATEGORY_NAME_TAKEN",
  categoryMoveIntoItself: "CATEGORY_MOVE_INTO_ITSELF",
  categoryRenamed: "CATEGORY_RENAMED",
  cleanupApplied: "CLEANUP_APPLIED",
  cleanupIgnored: "CLEANUP_IGNORED",
  cleanupRestored: "CLEANUP_RESTORED",
  cleanupDuplicate: "CLEANUP_DUPLICATE",

  // Areas (HA area registry)
  areaCreated: "AREA_CREATED",
  areaUpdated: "AREA_UPDATED",
  areaDeleted: "AREA_DELETED",
  areaNameTaken: "AREA_NAME_TAKEN",
  areaNotFound: "AREA_NOT_FOUND",

  // Labels
  labelCreated: "LABEL_CREATED",
  labelUpdated: "LABEL_UPDATED",
  labelDeleted: "LABEL_DELETED",
  labelNameTaken: "LABEL_NAME_TAKEN",
  labelNotFound: "LABEL_NOT_FOUND",
  /** More labels on one entry than LABELS_MAX and than it has in HA now (400, params `max`). */
  tooManyLabels: "TOO_MANY_LABELS",

  // Folders (empty folders of the tree)
  folderCreated: "FOLDER_CREATED",
  folderDeleted: "FOLDER_DELETED",
  folderExists: "FOLDER_EXISTS",
  folderNotFound: "FOLDER_NOT_FOUND",
  folderColorSaved: "FOLDER_COLOR_SAVED",
  folderOrderSaved: "FOLDER_ORDER_SAVED",

  // Helpers
  helperCreated: "HELPER_CREATED",
  helperSettingsInvalid: "HELPER_SETTINGS_INVALID",
  helperDeleted: "HELPER_DELETED",
  helperNotDeletable: "HELPER_NOT_DELETABLE",
  helperNotEditable: "HELPER_NOT_EDITABLE",
  helperSettingsSaved: "HELPER_SETTINGS_SAVED",
  helperValueSet: "HELPER_VALUE_SET",
  /** A value the helper cannot take (400, why in `problems`; core HELPER_VALUE_PROBLEM). */
  helperValueInvalid: "HELPER_VALUE_INVALID",
  /** Not in the state the helper has now: a counter at its limit, a timer that does not run (409). */
  helperValueNotNow: "HELPER_VALUE_NOT_NOW",
  /** A text helper with a pattern: HA answered "ok" and the old text still stands (409). */
  helperValueNotTaken: "HELPER_VALUE_NOT_TAKEN",
  /** Home Assistant refused the call, or did nothing for no reason HomeAce knows (409). */
  helperValueRefused: "HELPER_VALUE_REFUSED",
  /** Home Assistant has no value of it now: disabled, not available, starting (409). */
  helperValueUnavailable: "HELPER_VALUE_UNAVAILABLE",
  groupKindUnknown: "GROUP_KIND_UNKNOWN",
  groupMemberKind: "GROUP_MEMBER_KIND",
  groupMemberMissing: "GROUP_MEMBER_MISSING",
  groupTooManyMembers: "GROUP_TOO_MANY_MEMBERS",
  groupOnlyInHa: "GROUP_ONLY_IN_HA",
  groupRefused: "GROUP_REFUSED",
  groupContainsItself: "GROUP_CONTAINS_ITSELF",
  groupUncheckable: "GROUP_UNCHECKABLE",
  switchAsNotASwitch: "SWITCH_AS_NOT_A_SWITCH",
  switchAsAlready: "SWITCH_AS_ALREADY",
  switchAsKindUnknown: "SWITCH_AS_KIND_UNKNOWN",
  switchAsNoInvert: "SWITCH_AS_NO_INVERT",
  switchAsRefused: "SWITCH_AS_REFUSED",
  templateKindUnknown: "TEMPLATE_KIND_UNKNOWN",
  templateOnlyInHa: "TEMPLATE_ONLY_IN_HA",
  templateSettingLocked: "TEMPLATE_SETTING_LOCKED",
  templateRefused: "TEMPLATE_REFUSED",
  scheduleShape: "SCHEDULE_SHAPE",
  scheduleTime: "SCHEDULE_TIME",
  scheduleOverlap: "SCHEDULE_OVERLAP",
  scheduleTooMany: "SCHEDULE_TOO_MANY",
  scheduleExtraInvalid: "SCHEDULE_EXTRA_INVALID",
  sceneSaved: "SCENE_SAVED",
  sceneNotEditable: "SCENE_NOT_EDITABLE",
  scenePreviewShown: "SCENE_PREVIEW_SHOWN",
  sceneRestored: "SCENE_RESTORED",
  /** A save or preview with more devices than SCENE_MAX_DEVICES (400, params `max`). */
  sceneTooManyDevices: "SCENE_TOO_MANY_DEVICES",
  /** A save or preview whose devices or values HA could not take (400); names no value. */
  sceneValuesInvalid: "SCENE_VALUES_INVALID",
  sceneHiddenValueLost: "SCENE_HIDDEN_VALUE_LOST",
  sceneHiddenValueOpen: "SCENE_HIDDEN_VALUE_OPEN",

  // Editor
  flowUnsupported: "FLOW_UNSUPPORTED",
  flowSaved: "FLOW_SAVED",
  flowNotEditable: "FLOW_NOT_EDITABLE",
  flowGone: "FLOW_GONE",
  /** Disabled in HA and in no file HA hands out: HomeAce cannot read it while it is disabled. */
  flowDisabledElsewhere: "FLOW_DISABLED_ELSEWHERE",
  /** Also for scenes and helper, group and template settings (0.17.0): the text names the entity. */
  flowChangedInHa: "FLOW_CHANGED_IN_HA",
  /**
   * The entity ID is another entry's in HA by now than the one the page means (409, params
   * `entityId`; `SameEntryInterceptor`): nothing happened, and doing it again would hit the other
   * one. This one under a save place; the page knows the family by its prefix.
   */
  entryHandedOn: "ENTRY_HANDED_ON",
  /** The same under every other route without a text of its own. */
  entryHandedOnChange: "ENTRY_HANDED_ON_CHANGE",
  entryHandedOnDelete: "ENTRY_HANDED_ON_DELETE",
  entryHandedOnMove: "ENTRY_HANDED_ON_MOVE",
  entryHandedOnDuplicate: "ENTRY_HANDED_ON_DUPLICATE",
  entryHandedOnRun: "ENTRY_HANDED_ON_RUN",
  /** Turning on and off. */
  entryHandedOnSwitch: "ENTRY_HANDED_ON_SWITCH",
  /** Bringing back an earlier version. */
  entryHandedOnRestore: "ENTRY_HANDED_ON_RESTORE",
  /** "Schalter als …". */
  entryHandedOnCreate: "ENTRY_HANDED_ON_CREATE",
  flowInvalid: "FLOW_INVALID",
  numberNotExact: "NUMBER_NOT_EXACT",
  flowCreated: "FLOW_CREATED",
  flowDeleted: "FLOW_DELETED",
  tracesKept: "TRACES_KEPT",

  // Versions (Git light)
  versionsUnsupported: "VERSIONS_UNSUPPORTED",
  versionNotFound: "VERSION_NOT_FOUND",
  versionNamesFull: "VERSION_NAMES_FULL",
  versionSaved: "VERSION_SAVED",
  versionRestored: "VERSION_RESTORED",
  versionClosed: "VERSION_CLOSED",
  versionWouldDrop: "VERSION_WOULD_DROP",
  batterySettingsSaved: "BATTERY_SETTINGS_SAVED",
  batteryTypeSaved: "BATTERY_TYPE_SAVED",
  batteryWatchSaved: "BATTERY_WATCH_SAVED",
  batteryDeviceNotFound: "BATTERY_DEVICE_NOT_FOUND",
  batteryNotifyCreated: "BATTERY_NOTIFY_CREATED",
  batteryNotifyInvalid: "BATTERY_NOTIFY_INVALID",
  batteryNotifyTargetUnknown: "BATTERY_NOTIFY_TARGET_UNKNOWN",
  batteryNotifyTargetsSaved: "BATTERY_NOTIFY_TARGETS_SAVED",
  batteryNotifyMissing: "BATTERY_NOTIFY_MISSING",
  trashRestored: "TRASH_RESTORED",
  trashNotFound: "TRASH_NOT_FOUND",
  trashNotKept: "TRASH_NOT_KEPT",

  // AI access (MCP) and folder plans
  mcpSaved: "MCP_SAVED",
  mcpTokenRenewed: "MCP_TOKEN_RENEWED",
  aiPlanApplied: "AI_PLAN_APPLIED",
  aiPlanRejected: "AI_PLAN_REJECTED",
  aiPlanNotFound: "AI_PLAN_NOT_FOUND",
  aiPlanClosed: "AI_PLAN_CLOSED",
  aiOperationFailed: "AI_OPERATION_FAILED",

  // Check-up
  checkupIgnored: "CHECKUP_IGNORED",
  checkupRestored: "CHECKUP_RESTORED",

  // Entitäten einsortieren
  entitySortingSaved: "ENTITY_SORTING_SAVED",
  entitySortingMoved: "ENTITY_SORTING_MOVED",
  entitySortingUndone: "ENTITY_SORTING_UNDONE",
  entitySortingRunNotFound: "ENTITY_SORTING_RUN_NOT_FOUND",

  // Settings per HA user
  preferencesNoUser: "PREFERENCES_NO_USER",
  preferenceInvalid: "PREFERENCE_INVALID",

  // Own themes per HA user
  themesNoUser: "THEMES_NO_USER",
  themeInvalid: "THEME_INVALID",
  themeLimitReached: "THEME_LIMIT_REACHED",
  themeNotFound: "THEME_NOT_FOUND",

  // Blueprints (0.17)
  blueprintNotFound: "BLUEPRINT_NOT_FOUND",
  blueprintRefused: "BLUEPRINT_REFUSED",
  blueprintBusy: "BLUEPRINT_BUSY",
  blueprintPathInvalid: "BLUEPRINT_PATH_INVALID",
  blueprintExists: "BLUEPRINT_EXISTS",
  blueprintInvalid: "BLUEPRINT_INVALID",
  blueprintInUse: "BLUEPRINT_IN_USE",
  blueprintSaved: "BLUEPRINT_SAVED",
  blueprintDeleted: "BLUEPRINT_DELETED",
  blueprintCopyRestored: "BLUEPRINT_COPY_RESTORED",
  blueprintValuesInvalid: "BLUEPRINT_VALUES_INVALID",
  blueprintValuesMissing: "BLUEPRINT_VALUES_MISSING",
  blueprintNeedsNewerHa: "BLUEPRINT_NEEDS_NEWER_HA",
  blueprintNotUsed: "BLUEPRINT_NOT_USED",
  blueprintValuesSaved: "BLUEPRINT_VALUES_SAVED",
  blueprintVersionInvalid: "BLUEPRINT_VERSION_INVALID",
  blueprintVersionsBroken: "BLUEPRINT_VERSIONS_BROKEN",
  blueprintVersionsRestarted: "BLUEPRINT_VERSIONS_RESTARTED",
  blueprintVersionSaved: "BLUEPRINT_VERSION_SAVED",
  blueprintMoved: "BLUEPRINT_MOVED",
  blueprintAdopted: "BLUEPRINT_ADOPTED",
  blueprintAdoptDiffers: "BLUEPRINT_ADOPT_DIFFERS",
  blueprintAlreadyUsed: "BLUEPRINT_ALREADY_USED",
  blueprintAdoptNotOrigin: "BLUEPRINT_ADOPT_NOT_ORIGIN",
  blueprintVersionsDropChanged: "BLUEPRINT_VERSIONS_DROP_CHANGED",
  blueprintGoesAlongMissing: "BLUEPRINT_GOES_ALONG_MISSING",
  blueprintOutsideUnreadable: "BLUEPRINT_OUTSIDE_UNREADABLE",
  blueprintOnOtherVersion: "BLUEPRINT_ON_OTHER_VERSION",
  blueprintUnfinished: "BLUEPRINT_UNFINISHED",
  blueprintVersionUnfinished: "BLUEPRINT_VERSION_UNFINISHED",
  blueprintForeignUnfinished: "BLUEPRINT_FOREIGN_UNFINISHED",
  blueprintValueFixedOnly: "BLUEPRINT_VALUE_FIXED_ONLY",
  blueprintRunMaxInvalid: "BLUEPRINT_RUN_MAX_INVALID",
  blueprintRunModeInvalid: "BLUEPRINT_RUN_MODE_INVALID",
  blueprintRunMaxExceededInvalid: "BLUEPRINT_RUN_MAX_EXCEEDED_INVALID",
  blueprintTraceInvalid: "BLUEPRINT_TRACE_INVALID",
  blueprintInitialStateInvalid: "BLUEPRINT_INITIAL_STATE_INVALID",
  blueprintIconInvalid: "BLUEPRINT_ICON_INVALID",
  blueprintFieldsInvalid: "BLUEPRINT_FIELDS_INVALID",
  blueprintTriggerNameUnknown: "BLUEPRINT_TRIGGER_NAME_UNKNOWN",
  blueprintReplaceStill: "BLUEPRINT_REPLACE_STILL",
  blueprintNotChecked: "BLUEPRINT_NOT_CHECKED",
  blueprintGoesAlongRefused: "BLUEPRINT_GOES_ALONG_REFUSED",
  blueprintCannotStay: "BLUEPRINT_CANNOT_STAY",
  blueprintSwitchRefused: "BLUEPRINT_SWITCH_REFUSED",
} as const;

export type MessageId = (typeof MESSAGE_ID)[keyof typeof MESSAGE_ID];
