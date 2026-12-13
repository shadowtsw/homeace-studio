import { computed, nextTick, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { GroupKind } from "@/constants/groupHelpers";
import { flashElement } from "@/utils/flash";
import { groupKindOf, groupMisfit } from "@/utils/groupHelpers";

import type { DropSign } from "../dragDrop/useFlowEntityDrop";
import { usePlainEntityDrag } from "../dragDrop/usePlainEntityDrag";
import { useSignZone } from "../dragDrop/useSignZone";

type GroupMemberDropOptions = {
  /** Null while a new group has no member yet: the first one decides. */
  kind: Ref<GroupKind | null>;
  members: Ref<readonly string[]>;
  /** The group's own entity ID; null for a group not in HA yet. */
  selfId: Ref<string | null>;
  add: (entityId: string) => void;
};

/**
 * Dropping an entity from the list onto a group's members, like devices onto a scene: the members
 * light up while it is dragged, a sign says what a drop does, or in grey why it cannot.
 */
export function useGroupMemberDrop({ kind, members, selfId, add }: GroupMemberDropOptions) {
  const { t } = useI18n();
  const drag = usePlainEntityDrag();

  /** While an entity is dragged: what a drop does here, or why it cannot. */
  const sign = computed((): DropSign | null => {
    const entity = drag.dragged.value;
    if (!entity) return null;
    // HA does not load a disabled entity: it may go onto a folder, never into a group
    if (entity.isDisabled) return { text: t("flow.drop.why.disabled"), isOk: false };

    const misfit = groupMisfit({
      entityId: entity.entityId,
      kind: kind.value,
      members: members.value,
      selfId: selfId.value,
    });
    if (misfit) {
      const kindName = kind.value ? t(`group.kinds.${kind.value}`) : "";
      return { text: t(`group.drop.${misfit}`, { kind: kindName }), isOk: false };
    }
    if (kind.value) return { text: t("group.drop.add"), isOk: true };

    const becomes = groupKindOf(entity.domain);
    return { text: t("group.drop.becomes", { kind: t(`group.kinds.${becomes}`) }), isOk: true };
  });

  async function drop(): Promise<void> {
    const entity = drag.dragged.value;
    drag.markDrop();
    if (!entity) return;

    add(entity.entityId);
    await nextTick();
    const row = document.querySelector<HTMLElement>(
      `[data-group-member="${CSS.escape(entity.entityId)}"]`,
    );
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    flashElement(row);
  }

  const { isDropOver, isPointerOver, zone } = useSignZone({ sign, drop });

  return { sign, isDropOver, isPointerOver, zone };
}
