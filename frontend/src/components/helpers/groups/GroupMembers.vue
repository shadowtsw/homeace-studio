<template>
  <!-- Entities from the list can be dropped here, like devices onto a scene. -->
  <div
    v-drop-zone="canDrop ? drop.zone : null"
    class="group-members"
    :class="{
      'group-members--drop-ok': canDrop && drop.sign.value?.isOk,
      'group-members--drop-no': canDrop && drop.sign.value && !drop.sign.value.isOk,
      'group-members--drop-over': drop.isDropOver.value,
    }"
  >
    <span v-if="hasLabel" class="field-label">{{ t("group.members") }}</span>
    <!-- Only while the pointer is over it (the chip at the pointer says the same) -->
    <span
      v-if="canDrop && drop.sign.value && drop.isPointerOver.value"
      class="group-members__sign"
      :class="{ 'group-members__sign--no': !drop.sign.value.isOk }"
    >
      <span class="mdi" :class="drop.sign.value.isOk ? 'mdi-plus-circle-outline' : 'mdi-cancel'" />
      {{ drop.sign.value.text }}
    </span>

    <ol v-if="members.length" class="group-members__list">
      <li
        v-for="(id, index) in members"
        :key="id"
        class="group-members__row"
        :class="{ 'group-members__row--missing': isMissing(id) }"
        :data-group-member="id"
      >
        <!-- Taken out of a group that hides it: show it again in HA? -->
        <div v-if="asking === id" class="group-members__ask" role="alertdialog">
          <p>{{ t("group.askShow", { name: nameOf(id) }) }}</p>
          <div class="group-members__ask-buttons">
            <button class="btn btn--primary" type="button" @click="answer(id, true)">
              {{ t("group.showAgain") }}
            </button>
            <button class="btn" type="button" @click="answer(id, false)">
              {{ t("group.keepHidden") }}
            </button>
            <button class="btn" type="button" @click="asking = null">
              {{ t("group.keepIn") }}
            </button>
          </div>
        </div>
        <template v-else>
          <span
            class="mdi group-members__icon"
            :class="isMissing(id) ? 'mdi-link-variant-off' : iconOf(id)"
          />
          <!-- Next to the list (not in a dialog): name and ID open the member's details (owner, 05.12.) -->
          <component
            :is="isOpenable(id) ? 'button' : 'span'"
            class="group-members__main"
            :class="{ 'group-members__main--link': isOpenable(id) }"
            :type="isOpenable(id) ? 'button' : undefined"
            :title="isOpenable(id) ? t('group.openMember', { name: nameOf(id) }) : undefined"
            @click="isOpenable(id) && emit('open', id)"
          >
            <span class="group-members__name">{{ nameOf(id) }}</span>
            <small v-if="isMissing(id)">{{ t("group.missing") }}</small>
            <small v-else class="mono">{{ subOf(id) }}</small>
          </component>
          <button
            class="icon-btn"
            type="button"
            :disabled="index === 0"
            :aria-label="t('group.moveUp', { name: nameOf(id) })"
            :title="t('group.moveUp', { name: nameOf(id) })"
            @click="emit('move', index, -1)"
          >
            <span class="mdi mdi-arrow-up" />
          </button>
          <button
            class="icon-btn"
            type="button"
            :disabled="index === members.length - 1"
            :aria-label="t('group.moveDown', { name: nameOf(id) })"
            :title="t('group.moveDown', { name: nameOf(id) })"
            @click="emit('move', index, 1)"
          >
            <span class="mdi mdi-arrow-down" />
          </button>
          <button
            class="icon-btn"
            type="button"
            :aria-label="t('group.remove', { name: nameOf(id) })"
            :title="t('group.remove', { name: nameOf(id) })"
            @click="startRemove(id)"
          >
            <span class="mdi mdi-close" />
          </button>
        </template>
      </li>
    </ol>
    <p v-else class="group-members__empty">
      <span class="mdi mdi-tray-arrow-down" />
      {{ canDrop ? t("group.emptyDrop") : t("group.empty") }}
    </p>

    <p v-if="message" class="group-members__message" role="alert">
      <span class="mdi mdi-cancel" />{{ message }}
    </p>

    <EntityPickButton
      class="group-members__pick"
      :label="t('group.addMember')"
      :title="t('group.pickTitle')"
      :selected="members"
      :domains="pickerDomains"
      :is-technical-details-visible="isTechnicalDetailsVisible"
      :blocked-by="membersFull"
      @pick="tryAdd"
    />
    <small class="group-members__hint">{{ hint }}</small>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRef, watchEffect } from "vue";
import { useI18n } from "vue-i18n";

import EntityPickButton from "@/components/common/EntityPickButton.vue";
import { vDropZone } from "@/composables/dragDrop/useDragSession";
import { useGroupMemberDrop } from "@/composables/groups/useGroupMemberDrop";
import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import { useSensorGroupTypes } from "@/composables/groups/useSensorGroupTypes";
import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import {
  GROUP_KINDS,
  GROUP_MEMBER_DOMAINS,
  MAX_GROUP_MEMBERS,
  type GroupKind,
} from "@/constants/groupHelpers";
import { useLookupsStore } from "@/stores/lookupsStore";
import { domainOf } from "@/utils/entities/entityId";
import { groupMisfit } from "@/utils/groupHelpers";

/**
 * The members of a group in their order: dragging from the list or "+ Mitglied" adds, arrows move,
 * "×" takes one out (asking first, when the group hides its members). What does not fit is said.
 */
const props = withDefaults(
  defineProps<{
    members: string[];
    /** "Mitglieder" above the members; a section heading says it instead. */
    hasLabel?: boolean;
    /** Null while a new group has no member yet: the first one decides. */
    kind: GroupKind | null;
    /** Members HA does not have (any more); they stay until taken out. */
    missing: readonly string[];
    /** The group's own entity ID; null for a group not in HA yet. */
    selfId: string | null;
    /** Taking this member out asks "wieder anzeigen?" first. */
    asksOnRemove?: (entityId: string) => boolean;
    /** Dropping from the list; not inside a dialog, which covers the list. */
    canDrop: boolean;
    isTechnicalDetailsVisible: boolean;
  }>(),
  { hasLabel: true },
);

const emit = defineEmits<{
  add: [entityId: string];
  /** `showAgain`: the answer to "wieder anzeigen?", null when nothing was asked. */
  remove: [entityId: string, showAgain: boolean | null];
  move: [index: number, step: -1 | 1];
  /** A click on a member's name or ID: its details open, "← <group>" leads back. */
  open: [entityId: string];
}>();

const { t } = useI18n();
/** "+ Mitglied" at the limit: dimmed, a click says why (Fund 19). */
const membersFull = computed(() =>
  props.members.length >= MAX_GROUP_MEMBERS
    ? t("group.membersFull", { count: MAX_GROUP_MEMBERS })
    : null,
);
const lookups = useLookupsStore();

/** The member asking "wieder anzeigen?"; null when nothing asks. */
const asking = ref<string | null>(null);
/** Why the last pick could not join; null after one that did. */
const message = ref<string | null>(null);

const drop = useGroupMemberDrop({
  kind: toRef(props, "kind"),
  members: toRef(props, "members"),
  selfId: toRef(props, "selfId"),
  add: tryAdd,
});

const entityOf = (entityId: string) =>
  lookups.entities.find((entity) => entity.entityId === entityId);
const isMissing = (entityId: string): boolean => props.missing.includes(entityId);
/** Next to the list, a member HA has opens its details; in a dialog (no drop) nothing opens. */
const isOpenable = (entityId: string): boolean =>
  props.canDrop && !isMissing(entityId) && entityOf(entityId) !== undefined;
const nameOf = (entityId: string): string => entityOf(entityId)?.name ?? entityId;
const iconOf = (entityId: string): string =>
  DOMAIN_ICON[domainOf(entityId)] ?? FALLBACK_DOMAIN_ICON;
const subOf = (entityId: string): string => {
  const area = entityOf(entityId)?.areaName;
  return area ? `${entityId} · ${area}` : entityId;
};

const pickerDomains = computed(() =>
  props.kind
    ? [...GROUP_MEMBER_DOMAINS[props.kind]]
    : GROUP_KINDS.flatMap((kind) => GROUP_MEMBER_DOMAINS[kind]),
);
const sensorTypes = useSensorGroupTypes();
/**
 * Helpers that fit a group (number, button) are entries of the "Helfer" tab, never of "Entitäten"
 * (owner, 03.12.): where a drag is possible, the hint says where to find them.
 */
const helperHint = computed(() => {
  if (!props.canDrop) return null;
  if (!props.kind) return t("group.hintHelpers.any");
  return props.kind === "sensor" || props.kind === "button"
    ? t(`group.hintHelpers.${props.kind}`)
    : null;
});
const hint = computed(() => {
  const parts = props.kind
    ? [t("group.hintKind", { kind: t(`group.kinds.${props.kind}`) })]
    : [t("group.hintFirst")];
  // The order counts only for "Erster verfügbarer Wert", which an older HA does not offer
  if (props.kind === "sensor" && sensorTypes.hasFirstAvailable.value) {
    parts.push(t("group.hintOrder"));
  }
  if (helperHint.value) parts.push(helperHint.value);
  return parts.join(" ");
});

function tryAdd(entityId: string): void {
  const misfit = groupMisfit({
    entityId,
    kind: props.kind,
    members: props.members,
    selfId: props.selfId,
  });

  if (misfit === "already") {
    message.value = null;
    return;
  }
  if (misfit) {
    const kind = props.kind ? t(`group.kinds.${props.kind}`) : "";
    message.value = t(`group.misfit.${misfit}`, { name: nameOf(entityId), kind });
    return;
  }

  message.value = null;
  emit("add", entityId);
}

function startRemove(entityId: string): void {
  message.value = null;
  if (props.asksOnRemove?.(entityId)) asking.value = entityId;
  else emit("remove", entityId, null);
}

function answer(entityId: string, showAgain: boolean): void {
  asking.value = null;
  emit("remove", entityId, showAgain);
}

// Next to the list (not in a dialog), rows that cannot join turn pale while this group is open
const openGroup = useOpenGroup();
const openGroupToken = Symbol("group-members");
watchEffect(() => {
  if (!props.canDrop) return openGroup.hide(openGroupToken);
  openGroup.show(openGroupToken, {
    kind: props.kind,
    members: [...props.members],
    selfId: props.selfId,
  });
});
onBeforeUnmount(() => openGroup.hide(openGroupToken));

onMounted(() => void lookups.loadEntities());
</script>

<style scoped>
.group-members {
  position: relative;
  display: grid;
  gap: 8px;
  justify-items: start;
}

.group-members__list {
  display: grid;
  gap: 6px;
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}

.group-members__row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 8px 7px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface-2);
}

.group-members__row--missing {
  border-color: var(--err);
  background: var(--err-soft);
}

.group-members__icon {
  color: var(--kind-helper);
  font-size: var(--font-size-18);
}

.group-members__row--missing .group-members__icon,
.group-members__row--missing small {
  color: var(--err);
}

.group-members__main {
  display: grid;
  flex: 1;
  min-width: 0;
}

/* A member that opens its details: like a link row of "Abhängigkeiten" (DependencyUserRow) */
.group-members__main--link {
  margin: -4px 0 -4px -6px;
  padding: 4px 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.group-members__main--link:hover,
.group-members__main--link:focus-visible {
  background: var(--hover);
}

.group-members__name {
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-members__main small {
  overflow: hidden;
  color: var(--muted);
  font-size: var(--font-size-11-5);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-members__ask {
  display: grid;
  gap: 8px;
  width: 100%;
}

.group-members__ask p {
  margin: 0;
  font-size: var(--font-size-13);
  line-height: 1.45;
}

.group-members__ask-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.group-members__empty {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin: 0;
  padding: 14px 12px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-md);
  color: var(--muted);
  font-size: var(--font-size-13);
  line-height: 1.45;
}

.group-members__message {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  width: 100%;
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--err-soft);
  color: var(--err);
  font-size: var(--font-size-12-5);
  line-height: 1.4;
}

.group-members__hint {
  color: var(--faint);
  font-size: var(--font-size-12);
  line-height: 1.4;
}

/* While an entity is dragged: the members light up, or step back with the reason (as scenes). */
.group-members--drop-ok {
  outline: 1px dashed color-mix(in srgb, var(--kind-helper) var(--drop-fit-share), transparent);
  outline-offset: 6px;
  border-radius: 12px;
}

.group-members--drop-over {
  outline: 2px solid var(--kind-helper);
  background: color-mix(in srgb, var(--kind-helper) var(--drop-here-tint), transparent);
  box-shadow: var(--drop-here-shadow);
}

.group-members--drop-no > :is(.group-members__list, .group-members__empty) {
  opacity: 0.4;
}

/* Floats above the members, so nothing moves under the pointer. */
.group-members__sign {
  position: absolute;
  top: -8px;
  right: 0;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--kind-helper);
  color: #fff;
  font-size: var(--font-size-12);
  font-weight: 600;
}

.group-members__sign--no {
  background: var(--sunken);
  color: var(--muted);
  font-weight: 500;
}
</style>
