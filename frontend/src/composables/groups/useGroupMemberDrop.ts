import { computed, nextTick, ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { GroupKind } from "@/constants/groupHelpers";
import { carriesEntity, carriesPlainEntity } from "@/utils/dragDrop";
import { flashElement } from "@/utils/flash";
import { groupKindOf, groupMisfit } from "@/utils/groupHelpers";

import type { DropSign } from "../dragDrop/useFlowEntityDrop";
import { usePlainEntityDrag } from "../dragDrop/usePlainEntityDrag";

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
  const isDropOver = ref(false);

  /** While an entity is dragged: what a drop does here, or why it cannot. */
  const sign = computed((): DropSign | null => {
    const entity = drag.dragged.value;
    if (!entity) return null;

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

  function onDragOver(event: DragEvent): void {
    const carriesOurs = carriesPlainEntity(event.dataTransfer) || carriesEntity(event.dataTransfer);
    if (!carriesOurs || !sign.value?.isOk) return;

    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    isDropOver.value = true;
  }

  function onDragLeave(event: DragEvent): void {
    const into = event.relatedTarget as Node | null;
    if (!into || !(event.currentTarget as HTMLElement).contains(into)) isDropOver.value = false;
  }

  async function onDrop(event: DragEvent): Promise<void> {
    const entity = drag.dragged.value;
    const canDrop = sign.value?.isOk === true;
    isDropOver.value = false;
    drag.markDrop();
    if (!entity || !canDrop) return;
    event.preventDefault();

    add(entity.entityId);
    await nextTick();
    const row = document.querySelector<HTMLElement>(
      `[data-group-member="${CSS.escape(entity.entityId)}"]`,
    );
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    flashElement(row);
  }

  return { sign, isDropOver, onDragOver, onDragLeave, onDrop };
}
