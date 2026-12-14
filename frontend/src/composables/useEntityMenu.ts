import { nextTick, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { QuickMenuItem } from "@/components/common/QuickMenu.vue";
import { useContextMenuStore } from "@/stores/contextMenuStore";
import type {
  BlockSection,
  DisplayFlow,
  EditorCatalog,
  EntityOption,
  FlowChange,
  FlowKind,
} from "@/types/editor";
import { flashElement } from "@/utils/flash";
import { dropTargets, nextBlockId, type DropTarget } from "@/utils/flow/dropTargets";
import {
  entityFit,
  type ChoiceLabel,
  type EntityChoice,
  type EntityFit,
} from "@/utils/flow/entityBlocks";

import { choiceText } from "./dragDrop/useFlowEntityDrop";
import { useStateText } from "./texts/useStateText";

type EntityMenuOptions = {
  /** The open automation or script as shown; null when another kind of entry is open. */
  displayFlow: Ref<DisplayFlow | null>;
  /** The open automation or script; it is no target for itself. */
  flowId: Ref<string | null>;
  /** Its name, for the heading "Hinzufügen zu „…“". */
  flowName: Ref<string | null>;
  flowKind: Ref<FlowKind | null>;
  isFlowEditable: Ref<boolean>;
  isSceneOpen: Ref<boolean>;
  catalog: Ref<EditorCatalog | null>;
  applyChange: (change: FlowChange) => void;
  /** Phone: the details open over the list, so the new block is seen right away. */
  showDetail: () => void;
};

/** Ids of the flow targets in the context menu; other ids belong to the rest of the menu. */
const FLOW_PREFIX = "flow:";

/**
 * The part of an entity's context menu about the open flow: where it can go (every section and
 * branch, or why not), then, as the menu's next step, what it does there. This is the way on a
 * phone, where nothing can be dragged next to the flow.
 */
export function useEntityMenu(options: EntityMenuOptions) {
  const { displayFlow, flowId, flowName, flowKind, isFlowEditable, isSceneOpen, catalog } = options;
  const { applyChange, showDetail } = options;
  const { t } = useI18n();
  const stateText = useStateText();
  const contextMenu = useContextMenuStore();

  const sectionName = (root: BlockSection): string => {
    if (root === "trigger") return t("flow.when");
    if (root === "condition") return t("flow.if");
    return flowKind.value === "script" ? t("flow.sequence") : t("flow.thenSection");
  };

  const openFlow = (): DisplayFlow | null => (isFlowEditable.value ? displayFlow.value : null);

  /** The lines about the open flow, or a note how an entity gets into one. */
  function flowItems(entity: EntityOption): QuickMenuItem[] {
    const flow = openFlow();
    if (!flow) {
      const hint = isSceneOpen.value ? "entityMenu.sceneHint" : "entityMenu.openFlow";
      return [{ id: "hint", label: t(hint), icon: "mdi-information-outline", isNote: true }];
    }

    const targets = dropTargets(flow);
    const roots: BlockSection[] =
      flowKind.value === "script" ? ["action"] : ["trigger", "condition", "action"];
    const items = roots.flatMap((root) => rootItems({ entity, root, targets }));
    const [first] = items;
    if (first) first.heading = t("entityMenu.addTo", { name: flowName.value ?? "" });
    return items;
  }

  /** A flow line was picked: the next step, or the block right away when there is only one choice. */
  function pick(entity: EntityOption, id: string): boolean {
    if (!id.startsWith(FLOW_PREFIX)) return false;
    const flow = openFlow();
    const target = flow
      ? dropTargets(flow).find((item) => item.key === id.slice(FLOW_PREFIX.length))
      : undefined;
    if (target) offerChoices({ entity, target });
    return true;
  }

  /**
   * One section: its own line and its branches, or a note why the entity does not fit there; then
   * the lists of another kind inside it that take the entity (the conditions of a Wenn block).
   */
  function rootItems({
    entity,
    root,
    targets,
  }: {
    entity: EntityOption;
    root: BlockSection;
    targets: DropTarget[];
  }): QuickMenuItem[] {
    const fitIn = (section: BlockSection): EntityFit =>
      entity.entityId === flowId.value
        ? { reason: "self" }
        : entityFit({ entity, section, catalog: catalog.value });
    const fit = fitIn(root);
    const notes: QuickMenuItem[] = [];
    if ("reason" in fit) {
      const why = t(`flow.drop.why.${fit.reason}`);
      notes.push({
        id: `why:${root}`,
        label: `${sectionName(root)}: ${why}`,
        icon: "mdi-cancel",
        isNote: true,
      });
    }

    const items = targets
      .filter((target) => target.root === root && "choices" in fitIn(target.section))
      .map((target) => ({
        id: `${FLOW_PREFIX}${target.key}`,
        label: target.branch
          ? t("flow.drop.inBranch", { branch: target.branch.label })
          : sectionName(root),
        sub: subOf(target),
        icon: target.branch ? "mdi-subdirectory-arrow-right" : "mdi-plus-circle-outline",
        depth: target.depth,
      }));
    return [...notes, ...items];
  }

  /** What it becomes there; inside a branch which one it is, and what when the kind is another. */
  function subOf({ root, section, branch }: DropTarget): string {
    const what = t(`flow.drop.new.${section}`);
    if (!branch) return what;

    return section === root ? branch.context : `${what} · ${branch.context}`;
  }

  /** The second step: what it does there ("Bewegung erkannt", "Einschalten" …). */
  function offerChoices({ entity, target }: { entity: EntityOption; target: DropTarget }): void {
    const fit = entityFit({ entity, section: target.section, catalog: catalog.value });
    if ("reason" in fit) return;

    // One choice goes in at once, unless its second line says something to read
    const [only] = fit.choices;
    if (fit.choices.length === 1 && only && !only.isAsked) {
      insert({ target, choice: only });
      return;
    }

    const { entityId } = entity;
    const labelText = (label: ChoiceLabel): string => choiceText({ t, label, entityId, stateText });
    const firstCommon = fit.choices.findIndex((choice) => choice.isCommon);
    contextMenu.replace({
      title: target.branch ? `${entity.shortName} · ${target.branch.label}` : entity.shortName,
      items: fit.choices.map((choice, index) => ({
        id: String(index),
        label: labelText(choice.label),
        sub: choice.sub ? labelText(choice.sub) : undefined,
        heading: index === firstCommon ? t("flow.drop.common") : undefined,
      })),
      onPick: (id) => {
        const choice = fit.choices[Number(id)];
        if (choice) insert({ target, choice });
      },
    });
  }

  function insert({ target, choice }: { target: DropTarget; choice: EntityChoice }): void {
    const id = nextBlockId(target);
    contextMenu.close();
    applyChange({ type: "insert", listPath: target.listPath, item: choice.item });
    showDetail();

    void nextTick(() => {
      const block = document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`);
      block?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      flashElement(block);
    });
  }

  return { flowItems, pick };
}
