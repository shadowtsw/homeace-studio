import { ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SwitchAsKind } from "@/constants/switchAs";
import { ApiError } from "@/services/api";
import {
  setDeviceArea,
  updateEntities,
  updateEntity,
  updateEntityDisplay,
} from "@/services/entitiesService";
import { createSwitchAs } from "@/services/switchAsService";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntityExtrasStore } from "@/stores/entityExtrasStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type {
  BulkEntityChanges,
  BulkEntityResult,
  EntityChanges,
  EntityDisplayChanges,
  EntityProperties,
} from "@/types/entity";
import { chunked } from "@/utils/list";

/** The backend changes at most this many entities per request (docs/api.md → Entities). */
const BULK_MAX = 200;
/** HA has saved the rest of the change; only the area stayed (no name of its own). */
const REST_SAVED = "ENTRY_AREA_NEEDS_NAME_REST_SAVED";
/** Favorite and note: HomeAce Studio's own data, nothing in HA changes. */
const NOT_IN_HA = { isHaChange: false };

/** An entity named in a dialog: the one open, or one of several ticked. */
export type EntityRef = { entityId: string; name: string };

/** The switch in "… anzeigen als": its folder goes to the new helper. */
export type SwitchAsTarget = EntityRef & { categoryPath: string | null };

/**
 * Changing plain entities (0.16): the form, the switches, "Anzeige in Home Assistant", favorite and
 * note, the device's area (only after asking), and the same change for several ticked ones. Every
 * change ends in a toast; errors use the backend's texts.
 */
export function useEntityActions() {
  const { t } = useI18n();
  const detail = useEntityDetailStore();
  const extras = useEntityExtrasStore();
  const lookups = useLookupsStore();
  const entriesStore = useEntriesStore();
  const messages = useMessagesStore();
  const toasts = useToastStore();

  const isBusy = ref(false);
  /** The entity in "deaktivieren?"; null when the dialog is closed. */
  const disabling = ref<EntityRef | null>(null);
  /** The entity whose device's area the dialog changes; null when closed. */
  const deviceAreaOf = ref<EntityProperties | null>(null);
  /** Ticked entities in "Bereich" or "Weitere …"; null while that dialog is closed. */
  const bulkAreaIds = ref<string[] | null>(null);
  const bulkMoreIds = ref<string[] | null>(null);
  /** The switch in "… anzeigen als"; null when the dialog is closed. */
  const switchAsOf = ref<SwitchAsTarget | null>(null);

  function showError(error: unknown): void {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }

  /**
   * Runs one change; the list and the open details follow what HA has now. Favorite and note live in
   * HomeAce Studio only (`isHaChange: false`): the list is not read again for them.
   */
  async function run(
    action: () => Promise<void>,
    { isHaChange = true }: { isHaChange?: boolean } = {},
  ): Promise<boolean> {
    isBusy.value = true;
    try {
      await action();
      return true;
    } catch (error) {
      // The rest of the change is in HA: the details show it, the toast says what stayed
      if (error instanceof ApiError && error.messageId === REST_SAVED) void detail.refresh();
      showError(error);
      return false;
    } finally {
      isBusy.value = false;
      if (isHaChange) void lookups.loadEntities(true);
    }
  }

  /**
   * Name, icon, area, labels, aliases, hidden, enabled, "Anzeigen als".
   *
   * @returns The entity as HA has it after saving; null when it did not work.
   */
  async function save({
    entityId,
    changes,
  }: {
    entityId: string;
    changes: EntityChanges;
  }): Promise<EntityProperties | null> {
    let saved: EntityProperties | null = null;
    await run(async () => {
      const result = await updateEntity({ entityId, changes });
      saved = result.properties;
      detail.apply(result.properties);
      toasts.show({ text: savedText({ changes, ...result }) });
    });
    return saved;
  }

  function savedText({
    changes,
    reloadDelay,
    requiresRestart,
  }: {
    changes: EntityChanges;
    reloadDelay: number | null;
    requiresRestart: boolean;
  }): string {
    if (changes.isDisabled === false) {
      if (requiresRestart) return t("entity.toast.enabledRestart");
      if (reloadDelay) return t("entity.toast.enabledReload", { seconds: reloadDelay });
      return t("entity.toast.enabled");
    }
    if (changes.isDisabled === true) return t("entity.toast.disabled");
    return t("entity.toast.saved");
  }

  /** Unit and decimal places. @returns The entity as HA has it then; null when it did not work. */
  async function saveDisplay({
    entityId,
    changes,
  }: {
    entityId: string;
    changes: EntityDisplayChanges;
  }): Promise<EntityProperties | null> {
    let saved: EntityProperties | null = null;
    await run(async () => {
      saved = await updateEntityDisplay({ entityId, changes });
      detail.apply(saved);
      toasts.show({ text: t("entity.toast.saved") });
    });
    return saved;
  }

  function toggleFavorite(entity: EntityRef) {
    const isFavorite = !extras.isFavorite(entity.entityId);
    return run(async () => {
      await extras.setFavorite({ entityId: entity.entityId, isFavorite });
      if (detail.current?.entityId === entity.entityId)
        detail.apply({ ...detail.current, isFavorite });
      toasts.show({
        text: t(isFavorite ? "entity.toast.favoriteOn" : "entity.toast.favoriteOff", {
          name: entity.name,
        }),
      });
    }, NOT_IN_HA);
  }

  async function saveNote({ entityId, note }: { entityId: string; note: string }) {
    // Leaving the field without a change would only cause a request and a toast
    if (note.trim() === (extras.notes[entityId] ?? detail.current?.note ?? "")) return;

    await run(async () => {
      await extras.saveNote({ entityId, note });
      if (detail.current?.entityId === entityId)
        detail.apply({ ...detail.current, note: note.trim() || null });
      toasts.show({ text: t("toast.noteSaved") });
    }, NOT_IN_HA);
  }

  /** Switching off asks first: flows that use it no longer find it. */
  function askDisable(entity: EntityRef): void {
    disabling.value = entity;
  }

  async function confirmDisable(): Promise<void> {
    const entity = disabling.value;
    if (!entity) return;
    if (await save({ entityId: entity.entityId, changes: { isDisabled: true } }))
      disabling.value = null;
  }

  function askDeviceArea(properties: EntityProperties): void {
    deviceAreaOf.value = properties;
  }

  async function confirmDeviceArea(areaId: string | null): Promise<void> {
    const of = deviceAreaOf.value;
    if (!of) return;

    const isDone = await run(async () => {
      const result = await setDeviceArea({ entityId: of.entityId, areaId });
      const area = lookups.areas.find((item) => item.areaId === areaId)?.name ?? t("detail.noArea");
      const count = result.followingEntityIds.length;
      toasts.show({
        text: t(
          "entity.toast.deviceArea",
          { device: result.deviceName ?? of.deviceName ?? "", area, count },
          count,
        ),
      });
      await detail.refresh();
    });
    if (isDone) deviceAreaOf.value = null;
  }

  /**
   * The same change for several entities, in requests of at most 200. One that HA refuses never
   * stops the rest; the toast says how many worked and why the first other one did not.
   *
   * @returns The results, one per entity; empty when the request itself failed.
   */
  async function applyMany({
    entityIds,
    changes,
  }: {
    entityIds: string[];
    changes: BulkEntityChanges;
  }): Promise<BulkEntityResult[]> {
    const results: BulkEntityResult[] = [];

    await run(async () => {
      for (const part of chunked({ items: entityIds, size: BULK_MAX })) {
        const partResults = await updateEntities({ entityIds: part, changes });
        results.push(...partResults);
      }
      toasts.show(bulkToast(results));
      if (changes.isFavorite !== undefined || changes.note !== undefined) await extras.load();
      void detail.refresh();
    });
    return results;
  }

  function bulkToast(results: BulkEntityResult[]): { text: string; tone?: "error" } {
    const failed = results.filter((result) => !result.isOk);
    const total = results.length;
    if (failed.length === 0) return { text: t("entity.toast.bulkDone", { count: total }, total) };

    const first = failed[0];
    const reason = first?.message
      ? messages.textFor({
          error: new ApiError(first.message, 400, { params: first.params }),
          fallback: "",
        })
      : "";
    const done = total - failed.length;
    return {
      text: [t("entity.toast.bulkPartly", { done, total }), reason].filter(Boolean).join(" "),
      tone: "error",
    };
  }

  /**
   * "Als Leuchte, Abdeckung … anzeigen": HA makes a new helper and hides the switch, which keeps
   * switching. The helper goes into the switch's folder; the list and the open details follow.
   */
  async function confirmSwitchAs({
    kind,
    invert,
  }: {
    kind: SwitchAsKind;
    invert: boolean;
  }): Promise<void> {
    const target = switchAsOf.value;
    if (!target) return;

    const isDone = await run(async () => {
      await createSwitchAs({
        switchId: target.entityId,
        kind,
        invert,
        categoryPath: target.categoryPath,
      });
      await entriesStore.load();
      if (detail.current?.entityId === target.entityId) void detail.refresh();
      toasts.show({
        text: t("switchAs.created", { kind: t(`switchAs.kinds.${kind}`), name: target.name }),
      });
    });
    if (isDone) switchAsOf.value = null;
  }

  /** "Bereich" for several: own areas, or their devices' when asked to. */
  async function confirmBulkArea({
    areaId,
    useDeviceArea,
  }: {
    areaId: string | null;
    useDeviceArea: boolean;
  }): Promise<void> {
    const entityIds = bulkAreaIds.value;
    if (!entityIds) return;
    const results = await applyMany({ entityIds, changes: { areaId, useDeviceArea } });
    if (results.length > 0) bulkAreaIds.value = null;
  }

  async function confirmBulkMore(changes: BulkEntityChanges): Promise<void> {
    const entityIds = bulkMoreIds.value;
    if (!entityIds) return;
    const results = await applyMany({ entityIds, changes });
    if (results.length > 0) bulkMoreIds.value = null;
  }

  return {
    isBusy,
    bulkAreaIds,
    openBulkArea: (entityIds: string[]) => (bulkAreaIds.value = entityIds),
    cancelBulkArea: () => (bulkAreaIds.value = null),
    confirmBulkArea,
    bulkMoreIds,
    openBulkMore: (entityIds: string[]) => (bulkMoreIds.value = entityIds),
    cancelBulkMore: () => (bulkMoreIds.value = null),
    confirmBulkMore,
    save,
    saveDisplay,
    toggleFavorite,
    saveNote,
    disabling,
    askDisable,
    cancelDisable: () => (disabling.value = null),
    confirmDisable,
    deviceAreaOf,
    askDeviceArea,
    cancelDeviceArea: () => (deviceAreaOf.value = null),
    confirmDeviceArea,
    applyMany,
    switchAsOf,
    askSwitchAs: (target: SwitchAsTarget) => (switchAsOf.value = target),
    cancelSwitchAs: () => (switchAsOf.value = null),
    confirmSwitchAs,
  };
}
