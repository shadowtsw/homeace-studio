import { nextTick } from "vue";
import { useI18n } from "vue-i18n";

import type { QuickMenuItem } from "@/components/common/QuickMenu.vue";
import type { useCategoryActions } from "@/composables/actions/useCategoryActions";
import type { useCreateActions } from "@/composables/actions/useCreateActions";
import type { useEntityActions } from "@/composables/actions/useEntityActions";
import type { useEntityBulkMove } from "@/composables/actions/useEntityBulkMove";
import type { useEntryActions } from "@/composables/actions/useEntryActions";
import type { useFromBlueprint } from "@/composables/blueprints/useFromBlueprint";
import { useNewGroup } from "@/composables/groups/useNewGroup";
import type { useStudioData } from "@/composables/studio/useStudioData";
import type { useEntityMenu } from "@/composables/useEntityMenu";
import { ENTRY_ACTION } from "@/constants/entries";
import { GROUP_ICON } from "@/constants/groupHelpers";
import { isSwitchAsKind, SWITCH_AS_ICON, SWITCH_DOMAIN } from "@/constants/switchAs";
import { useAreasStore } from "@/stores/areasStore";
import { useBlueprintDeleteStore } from "@/stores/blueprintDeleteStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useContextMenuStore, type ContextMenuModel } from "@/stores/contextMenuStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEntityExtrasStore } from "@/stores/entityExtrasStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";
import { canDeleteFolder, findCategoryNode } from "@/utils/categories/categoryTree";
import {
  blueprintKey,
  canDeleteBlueprint,
  canMakeBlueprintOf,
} from "@/utils/blueprints/blueprintList";
import { placeMenu } from "@/utils/blueprints/placeMenu";
import { CONTEXT_KIND, parseContextKey } from "@/utils/contextMenu";
import {
  canDelete,
  canDuplicate,
  canToggle,
  isOn,
  supportsAction,
  toggleAction,
} from "@/utils/entries/entryActions";

import type { ContextMenuResolver } from "./useContextMenuTriggers";

/** Whose labels the picker changes: the ticked rows, or the one row of a context menu. */
export type LabelTarget = { kind: "entries" | "entities"; field: HTMLElement; ids: string[] };

type StudioContextMenuOptions = {
  data: ReturnType<typeof useStudioData>;
  actions: ReturnType<typeof useCategoryActions>;
  create: ReturnType<typeof useCreateActions>;
  entryActions: ReturnType<typeof useEntryActions>;
  entityActions: ReturnType<typeof useEntityActions>;
  entityMove: ReturnType<typeof useEntityBulkMove>;
  entityMenu: ReturnType<typeof useEntityMenu>;
  /** Opens a row (entry or entity) in the details, like a click. */
  select: (entityId: string) => void;
  openLabels: (target: LabelTarget) => void;
  pickColor: (path: string) => void;
  /** "Aus Blueprint …" of a folder: the blueprints as the next step of the same menu. */
  fromBlueprint: Pick<ReturnType<typeof useFromBlueprint>, "isBusy" | "showStep">;
};

/** The folder line that opens the step with the blueprints. */
const FROM_BLUEPRINT_LINE = "fromBlueprint";

/** A menu line with what it does; notes have no `run`. */
type Line = QuickMenuItem & { run?: () => void };

/** A group of lines under one heading (the heading sits on its first line). */
function group(heading: string | undefined, lines: Line[]): Line[] {
  const [first, ...rest] = lines;
  return first ? [{ ...first, heading }, ...rest] : [];
}

/**
 * What the one context menu offers for an element (0.16): the actions the row, the bulk bar, the
 * details or the tree already have, grouped like the dummy ("Ordnen", "Home Assistant" …). A right
 * click on a ticked row (with others ticked) acts on all ticked rows of its kind.
 */
export function useStudioContextMenu(options: StudioContextMenuOptions): ContextMenuResolver {
  const { data, actions, create, entryActions, entityActions, entityMove, entityMenu } = options;
  const { t } = useI18n();
  const studio = useStudioStore();
  const blueprints = useBlueprintsStore();
  const ownBlueprint = useOwnBlueprintStore();
  const blueprintDelete = useBlueprintDeleteStore();
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const extras = useEntityExtrasStore();
  const areas = useAreasStore();
  const contextMenu = useContextMenuStore();
  const newGroup = useNewGroup({
    select: options.select,
    currentFolder: () => data.currentFolder.value,
  });
  /** The row of the last pick: pickers open next to it (the menu is closed by then). */
  let pickedAt: HTMLElement | null = null;

  /** A pick closes the menu, then runs its line; `extraPick` handles steps of its own first. */
  function model(
    title: string,
    lines: Line[],
    extraPick?: (id: string) => boolean,
  ): ContextMenuModel {
    return {
      title,
      items: lines.map(({ run: _run, ...item }) => item),
      onPick: (id) => {
        if (extraPick?.(id)) return;
        const line = lines.find((item) => item.id === id);
        if (!line?.run) return;
        pickedAt = contextMenu.current?.anchor ?? null;
        contextMenu.close();
        line.run();
      },
    };
  }

  /** A picker next to the row; when the row is gone meanwhile, nothing opens. */
  function withField(open: (at: HTMLElement) => void): void {
    if (pickedAt?.isConnected) open(pickedAt);
  }

  const labelsLine = (kind: LabelTarget["kind"], ids: string[], sub?: string): Line => ({
    id: "labels",
    label: t("contextMenu.labels"),
    sub,
    icon: "mdi-label-outline",
    run: () => withField((field) => options.openLabels({ kind, field, ids })),
  });

  const favoriteLine = (isFavorite: boolean, run: () => void): Line => ({
    id: "favorite",
    label: isFavorite ? t("contextMenu.favoriteRemove") : t("contextMenu.favoriteAdd"),
    icon: isFavorite ? "mdi-star-off-outline" : "mdi-star-outline",
    run,
  });

  const clearLine = (run: () => void): Line[] =>
    group(t("contextMenu.group.selection"), [
      { id: "clear", label: t("list.clearChecked"), icon: "mdi-close", run },
    ]);

  // ---------- entities ----------
  const entityById = (entityId: string): EntityOption | undefined =>
    lookups.entities.find((item) => item.entityId === entityId) ??
    lookups.disabledEntities.find((item) => item.entityId === entityId);

  /** The bulk bar's actions for all ticked entities. */
  function manyEntities(ids: string[]): ContextMenuModel {
    return model(t("contextMenu.manyEntities", { count: ids.length }, ids.length), [
      {
        id: "move",
        label: t("list.moveTo"),
        icon: "mdi-folder-move-outline",
        run: () => entityMove.start(ids),
      },
      {
        id: "area",
        label: t("contextMenu.area"),
        icon: "mdi-map-marker-outline",
        run: () => entityActions.openBulkArea(ids),
      },
      labelsLine("entities", ids),
      {
        id: "more",
        label: t("contextMenu.more"),
        icon: "mdi-tune-variant",
        run: () => entityActions.openBulkMore(ids),
      },
      {
        id: "takeOut",
        label: t("list.takeOut"),
        icon: "mdi-folder-remove-outline",
        run: () => void entityMove.move({ entityIds: ids, categoryPath: null }),
      },
      {
        id: "group",
        label: t("group.together"),
        icon: GROUP_ICON,
        run: () => newGroup.startFrom(ids),
      },
      ...clearLine(() => studio.clearChecked()),
    ]);
  }

  /**
   * A switch: "Als Leuchte, Abdeckung … anzeigen …", or, once HA shows it as something else, a line
   * to that helper (like the details' "Anzeige in Home Assistant").
   */
  function switchAsLines(entity: EntityOption): Line[] {
    if (entity.domain !== SWITCH_DOMAIN) return [];

    const helper = entriesStore.entries.find(
      (entry) => entry.switchAs?.switchId === entity.entityId,
    );
    if (helper && isSwitchAsKind(helper.domain)) {
      return [
        {
          id: "switchAsHelper",
          label: t("switchAs.menuNow", { kind: t(`switchAs.kinds.${helper.domain}`) }),
          sub: t("switchAs.toHelper"),
          icon: SWITCH_AS_ICON[helper.domain],
          run: () => options.select(helper.entityId),
        },
      ];
    }
    return [
      {
        id: "switchAs",
        label: t("switchAs.start"),
        sub: entity.isDisabled ? t("switchAs.whileDisabled") : undefined,
        icon: "mdi-swap-horizontal",
        isDisabled: entity.isDisabled,
        // The dialog names who uses the switch: that needs its details open
        run: () => {
          options.select(entity.entityId);
          entityActions.askSwitchAs({
            entityId: entity.entityId,
            name: entity.name,
            categoryPath: entity.categoryPath,
          });
        },
      },
    ];
  }

  function entityMenuOf(entityId: string): ContextMenuModel | null {
    if (studio.checkedEntityIds.size > 1 && studio.checkedEntityIds.has(entityId))
      return manyEntities([...studio.checkedEntityIds]);

    const entity = entityById(entityId);
    if (!entity) return null;
    const ref = { entityId, name: entity.name };
    const favorite = favoriteLine(
      extras.isFavorite(entityId),
      () => void entityActions.toggleFavorite(ref),
    );
    // The open flow first: that is what a phone user comes for
    const flowLines: Line[] = entity.isDisabled
      ? [{ id: "disabled", label: t("contextMenu.disabledNote"), icon: "mdi-cancel", isNote: true }]
      : entityMenu.flowItems(entity);
    const pickFlow = (id: string): boolean => entityMenu.pick(entity, id);

    if (!entity.isInRegistry) {
      const note: Line = {
        id: "noRegistry",
        label: t("contextMenu.noRegistry"),
        icon: "mdi-folder-off-outline",
        isNote: true,
      };
      return model(
        entity.name,
        [...flowLines, note, ...group(t("contextMenu.group.studio"), [favorite])],
        pickFlow,
      );
    }

    const organize = group(t("contextMenu.group.organize"), [
      {
        id: "folder",
        label: t("entityMenu.folder"),
        sub: entity.categoryPath
          ? t("entityMenu.folderNow", { path: entity.categoryPath })
          : t("entityMenu.noFolder"),
        icon: "mdi-folder-move-outline",
        run: () => actions.startMoveEntity(entity),
      },
      {
        id: "area",
        label: t("contextMenu.area"),
        sub: entity.areaName
          ? t("contextMenu.areaNow", { area: entity.areaName })
          : t("contextMenu.noArea"),
        icon: "mdi-map-marker-outline",
        run: () => entityActions.openBulkArea([entityId]),
      },
      labelsLine(
        "entities",
        [entityId],
        entity.labels.length > 0 ? entity.labels.join(", ") : t("contextMenu.noLabels"),
      ),
      favorite,
    ]);
    const homeAssistant = group(t("contextMenu.group.ha"), [
      {
        id: "hide",
        label: entity.isHidden ? t("contextMenu.show") : t("contextMenu.hide"),
        sub: entity.isDisabled ? t("contextMenu.hideWhileDisabled") : undefined,
        icon: entity.isHidden ? "mdi-eye-outline" : "mdi-eye-off-outline",
        isDisabled: entity.isDisabled,
        run: () => void entityActions.save({ entityId, changes: { isHidden: !entity.isHidden } }),
      },
      ...switchAsLines(entity),
      // The list does not know who disabled it; HA's refusal (device off) comes as a toast
      entity.isDisabled
        ? {
            id: "enable",
            label: t("contextMenu.enable"),
            icon: "mdi-power",
            run: () => void entityActions.save({ entityId, changes: { isDisabled: false } }),
          }
        : {
            id: "disable",
            label: t("contextMenu.disable"),
            icon: "mdi-cancel",
            // The dialog lists who still uses it: that needs its details open
            run: () => {
              options.select(entityId);
              entityActions.askDisable(ref);
            },
          },
      {
        id: "renameId",
        label: t("contextMenu.renameId"),
        icon: "mdi-card-account-details-outline",
        run: () => entryActions.startRenameId({ entry: ref, preset: null }),
      },
    ]);
    return model(entity.name, [...flowLines, ...organize, ...homeAssistant], pickFlow);
  }

  // ---------- entries ----------
  /** The bulk bar's actions for all ticked entries. */
  function manyEntries(ids: string[]): ContextMenuModel {
    return model(t("contextMenu.manyEntries", { count: ids.length }, ids.length), [
      {
        id: "move",
        label: t("list.moveTo"),
        icon: "mdi-folder-move-outline",
        run: () => actions.startMoveMany(ids),
      },
      {
        id: "area",
        label: t("contextMenu.area"),
        icon: "mdi-map-marker-outline",
        run: () => areas.startSetArea(ids),
      },
      labelsLine("entries", ids),
      {
        id: "takeOut",
        label: t("list.takeOut"),
        icon: "mdi-folder-remove-outline",
        run: () => void actions.moveEntries({ entityIds: ids, categoryPath: null }),
      },
      ...clearLine(() => studio.clearChecked()),
    ]);
  }

  function entryMenuOf(entityId: string): ContextMenuModel | null {
    if (studio.checkedIds.size > 1 && studio.checkedIds.has(entityId))
      return manyEntries([...studio.checkedIds]);

    const entry = entriesStore.entries.find((item) => item.entityId === entityId);
    if (!entry) return null;
    const run = actionLines(entry);

    const own: Line[] = [];
    if (entry.isInRegistry)
      own.push({
        id: "rename",
        label: t("contextMenu.rename"),
        sub: t("contextMenu.renameSub"),
        icon: "mdi-pencil-outline",
        run: () => startRename(entry),
      });
    if (canDuplicate(entry))
      own.push({
        id: "duplicate",
        label: t("contextMenu.duplicate"),
        sub: t("contextMenu.duplicateSub"),
        icon: "mdi-content-copy",
        run: () => void entryActions.duplicate({ entry, place: "list" }),
      });
    // 0.17 scene B: right under "Duplizieren", only for flows not made from a blueprint
    if (canMakeBlueprintOf(entry, blueprints.byUser.get(entry.entityId)))
      own.push({
        id: "makeBlueprint",
        label: t("blueprints.own.make"),
        sub: t("blueprints.own.makeSub"),
        icon: "mdi-floor-plan",
        run: () => void ownBlueprint.startFromEntry(entry.entityId),
      });
    own.push(favoriteLine(entry.isFavorite, () => void entryActions.toggleFavorite(entry)));

    const organize = entry.isInRegistry
      ? group(t("contextMenu.group.organize"), [
          {
            id: "folder",
            label: t("entityMenu.folder"),
            sub: entry.categoryPath
              ? t("entityMenu.folderNow", { path: entry.categoryPath })
              : t("entityMenu.noFolder"),
            icon: "mdi-folder-move-outline",
            run: () => actions.startMoveMany([entityId]),
          },
          {
            id: "area",
            label: t("contextMenu.area"),
            icon: "mdi-map-marker-outline",
            run: () => areas.startSetArea([entityId]),
          },
          labelsLine(
            "entries",
            [entityId],
            entry.labels.length > 0
              ? entry.labels.map((label) => label.name).join(", ")
              : t("contextMenu.noLabels"),
          ),
        ])
      : [];
    const remove = canDelete(entry)
      ? group(t("contextMenu.group.ha"), [
          {
            id: "delete",
            label: t("contextMenu.delete"),
            icon: "mdi-delete-outline",
            isDanger: true,
            // Like the details: the dialog lists who still uses it
            run: () => {
              options.select(entityId);
              entryActions.askDelete(entry);
            },
          },
        ])
      : [];

    const ownHeading = run.length > 0 ? t("contextMenu.group.entry") : undefined;
    return model(entry.name, [...run, ...group(ownHeading, own), ...organize, ...remove]);
  }

  /** On/off and run, as the row and the details offer them. */
  function actionLines(entry: Entry): Line[] {
    const lines: Line[] = [];
    if (canToggle(entry)) {
      const action = toggleAction(entry);
      lines.push({
        id: "toggle",
        label: isOn(entry) ? t("contextMenu.turnOff") : t("contextMenu.turnOn"),
        icon: "mdi-power",
        run: () => void entryActions.act({ entry, action }),
      });
    }
    if (supportsAction({ entry, action: ENTRY_ACTION.run }))
      lines.push({
        id: "run",
        label: t(`detail.run.${entry.domain}`),
        icon: "mdi-play",
        run: () => void entryActions.act({ entry, action: ENTRY_ACTION.run }),
      });
    return lines;
  }

  /** Renaming starts in the row when the row is shown, else in the details' title. */
  function startRename(entry: Entry): void {
    const row = document.querySelector(
      `.entry-list-row[data-entity-id="${CSS.escape(entry.entityId)}"]`,
    );
    if (!row) options.select(entry.entityId);
    void nextTick(() =>
      studio.startRename({ entityId: entry.entityId, place: row ? "list" : "title" }),
    );
  }

  // ---------- folders and areas ----------
  function folderMenuOf(path: string): ContextMenuModel | null {
    const node = findCategoryNode(data.tree.value, path);
    if (!node) return null;
    const { fromBlueprint } = options;
    // "Aus Blueprint …" opens its next step in the same menu instead of closing it
    const stepPick = (id: string): boolean => {
      if (id !== FROM_BLUEPRINT_LINE) return false;
      void fromBlueprint.showStep({ categoryPath: path, name: node.name });
      return true;
    };
    const lines: Line[] = [
      {
        id: "subfolder",
        label: t("contextMenu.subfolder"),
        icon: "mdi-folder-plus-outline",
        run: () => create.startFolder(path),
      },
      {
        id: FROM_BLUEPRINT_LINE,
        label: t("contextMenu.fromBlueprint"),
        icon: "mdi-floor-plan",
        ...(fromBlueprint.isBusy.value ? { isDisabled: true, sub: t("blueprints.from.busy") } : {}),
      },
      {
        id: "color",
        label: t("contextMenu.color"),
        icon: "mdi-palette-outline",
        run: () => options.pickColor(path),
      },
      {
        id: "rename",
        label: t("contextMenu.renameFolder"),
        icon: "mdi-pencil-outline",
        run: () => actions.startRename(path),
      },
      canDeleteFolder(node)
        ? {
            id: "delete",
            label: t("contextMenu.deleteFolder"),
            icon: "mdi-delete-outline",
            isDanger: true,
            run: () => void create.deleteFolder(path),
          }
        : {
            id: "deleteNote",
            label: t("contextMenu.deleteOnlyEmpty"),
            icon: "mdi-information-outline",
            isNote: true,
          },
    ];
    return model(node.name, lines, stepPick);
  }

  /** A blueprint row: "Löschen …", greyed out with the reason while anything runs on it. */
  function blueprintMenuOf(key: string): ContextMenuModel | null {
    const row = blueprints.rows.find((item) => blueprintKey(item) === key);
    if (!row) return null;
    const why = blueprintDelete.whyNot(row);
    const lines: Line[] = canDeleteBlueprint(row)
      ? group(t("contextMenu.group.ha"), [
          {
            id: "delete",
            label: t("contextMenu.delete"),
            icon: "mdi-delete-outline",
            isDanger: true,
            ...(why ? { isDisabled: true, sub: why } : {}),
            run: () => {
              blueprints.pick(row);
              blueprintDelete.ask(row);
            },
          },
        ])
      : [];
    return model(row.name, lines);
  }

  function areaMenuOf(areaId: string): ContextMenuModel {
    const area = lookups.areas.find((item) => item.areaId === areaId);
    // "Ohne Bereich" has nothing to offer: the placeholder says so
    if (!area) return model(t("areas.none"), []);
    return model(area.name, [
      {
        id: "edit",
        label: t("contextMenu.editArea"),
        icon: "mdi-pencil-outline",
        run: () => areas.startEdit(area),
      },
      {
        id: "delete",
        label: t("contextMenu.deleteArea"),
        icon: "mdi-delete-outline",
        isDanger: true,
        run: () => areas.startDelete(area),
      },
    ]);
  }

  return (key) => {
    const parsed = parseContextKey(key);
    if (!parsed) return null;
    if (parsed.kind === CONTEXT_KIND.entity) return entityMenuOf(parsed.id);
    if (parsed.kind === CONTEXT_KIND.entry) return entryMenuOf(parsed.id);
    if (parsed.kind === CONTEXT_KIND.folder) return folderMenuOf(parsed.id);
    if (parsed.kind === CONTEXT_KIND.place) return placeMenu.value?.(parsed.id) ?? null;
    if (parsed.kind === CONTEXT_KIND.blueprint) return blueprintMenuOf(parsed.id);
    return areaMenuOf(parsed.id);
  };
}
