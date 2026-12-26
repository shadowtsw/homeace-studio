<template>
  <template v-for="row in rows" :key="row.key">
    <!-- "+ Option N" / "+ Sonst" after the options, before "Sonst" (as in HA's editor) -->
    <div v-if="row.view === null" class="flow-branches__adds">
      <AddBlockButton
        v-for="add in adds"
        :key="add.kind"
        :label="addLabel(add)"
        :data-branch-add="add.kind"
        @add="editing?.addBranch({ block, add })"
      />
    </div>
    <div
      v-else
      class="flow-block__branch flow-stack"
      :class="row.view.isSplit ? null : dropClass(row.view.branch.add)"
      :data-drop-key="row.view.isSplit ? undefined : row.view.lists[0]?.key"
      :data-branch-new="newKindOf(row.view.branch)"
    >
      <div v-if="row.view.branch.label" class="flow-block__branch-label">
        {{ row.view.branch.label }}
        <button
          v-if="isEditable && row.view.branch.place"
          type="button"
          class="icon-btn flow-branches__menu"
          :aria-label="t('flow.branch.menuLabel', { name: row.view.branch.label })"
          :title="t('flow.branch.menuLabel', { name: row.view.branch.label })"
          data-branch-menu
          @click="(event: MouseEvent) => openMenu(row.view?.branch, event)"
        >
          <span class="mdi mdi-dots-vertical" />
        </button>
      </div>

      <!-- An option has its conditions and its actions apart, each a drop place (Fund 40) -->
      <template v-if="row.view.isSplit">
        <div
          v-for="list in row.view.lists"
          :key="list.key"
          class="flow-branches__list flow-stack"
          :class="dropClass(list.targets)"
          :data-drop-key="list.key"
          :data-branch-list="list.targets[0]?.section"
        >
          <FlowBranchList :list="list" :is-technical-details-visible="isTechnicalDetailsVisible" />
        </div>
      </template>
      <template v-else>
        <FlowBranchList
          v-for="list in row.view.lists"
          :key="list.key"
          :list="list"
          :is-technical-details-visible="isTechnicalDetailsVisible"
        />
      </template>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, inject, provide } from "vue";
import { useI18n } from "vue-i18n";

import { FLOW_EDITING, FLOW_IN_DISABLED } from "@/composables/flow/flowEditing";
import type { AddTarget, BranchAdd, DisplayBlock, DisplayBranch } from "@/types/editor";
import type { BranchList } from "@/types/flowBranches";
import { alwaysNoteOf, noteLeadKey } from "@/utils/flow/branchNotes";
import { blocksInList, dropKey } from "@/utils/flow/dropTargets";

import AddBlockButton from "./AddBlockButton.vue";
import FlowBranchList from "./FlowBranchList.vue";

/**
 * The branches of an unfolded block (Wenn / Dann, the options of "Auswählen", loops …). An option
 * shows its conditions and its actions as two lists with a heading, each its own drop place
 * (0.17.0, Fund 40); "+ Option N" / "+ Sonst" add a branch, the ⋮ at a branch's head moves,
 * copies or removes it (Fund 39).
 */
const props = defineProps<{
  block: DisplayBlock;
  isTechnicalDetailsVisible: boolean;
}>();

type BranchView = { branch: DisplayBranch; isSplit: boolean; lists: BranchList[] };

const { t } = useI18n();
const editing = inject(FLOW_EDITING, null);
const isEditable = computed(() => Boolean(editing?.isEditable.value));

/** This block or one above it is disabled: HA skips all of it, so no hint says what it would do. */
const isAboveOff = inject(FLOW_IN_DISABLED, null);
const isOff = computed(() => props.block.isDisabled || Boolean(isAboveOff?.value));
provide(FLOW_IN_DISABLED, isOff);

const adds = computed(() => (isEditable.value ? (props.block.branchAdds ?? []) : []));

/** The branches in order, the row of "+ …" before the first "Sonst" (else at the end). */
const rows = computed(() => {
  const rows: { key: string; view: BranchView | null }[] = props.block.branches.map(
    (branch, index) => ({ key: `branch-${index}`, view: viewOf(branch) }),
  );
  if (adds.value.length === 0) return rows;
  const at = props.block.branches.findIndex((branch) => branch.place?.kind === "fallback");
  rows.splice(at === -1 ? rows.length : at, 0, { key: "adds", view: null });
  return rows;
});

/** A branch whose lists have a name shows them apart: the conditions and actions of an option. */
function viewOf(branch: DisplayBranch): BranchView {
  const isSplit = branch.add.some((target) => target.label !== undefined);
  const parts = isSplit
    ? branch.add.map((target) => ({
        targets: [target],
        heading: target.label ?? null,
        blocks: blocksInList({ branch, target }),
      }))
    : [{ targets: branch.add, heading: null, blocks: branch.blocks }];
  return {
    branch,
    isSplit,
    lists: parts.map((part) => ({
      ...part,
      key: part.targets[0] ? dropKey(part.targets[0]) : "none",
      note: emptyNote(branch, part.targets[0], part.blocks),
    })),
  };
}

/**
 * HA takes no condition as met: said in the empty list, also when everything in it is disabled
 * (HA skips those); nothing is said under a disabled block. Else a read-only list says it is empty.
 */
function emptyNote(
  branch: DisplayBranch,
  target: AddTarget | undefined,
  blocks: DisplayBlock[],
): BranchList["note"] {
  const always =
    target && !isOff.value ? alwaysNoteOf({ block: props.block, branch, target, blocks }) : null;
  if (always) {
    const lead = t(`flow.branch.${noteLeadKey(always)}`);
    return {
      text: t(`flow.branch.${always.key}`, { lead }),
      isBlocking: always.isBlocking,
      isAlways: true,
    };
  }
  if (blocks.length > 0 || isEditable.value) return null;
  return { text: t("flow.emptyBranch"), isBlocking: false, isAlways: false };
}

function addLabel(add: BranchAdd): string {
  return add.kind === "option"
    ? t("flow.branch.addOption", { number: add.number })
    : t("flow.branch.addFallback");
}

function openMenu(branch: DisplayBranch | undefined, event: MouseEvent): void {
  if (!branch) return;
  editing?.openBranchMenu({
    block: props.block,
    branch,
    anchor: event.currentTarget as HTMLElement,
  });
}

/** The last option and "Sonst" are found by their kind once added, to flash. */
function newKindOf(branch: DisplayBranch): string | undefined {
  const place = branch.place;
  if (!place) return undefined;
  if (place.kind === "fallback") return "fallback";
  return place.index === place.count - 1 ? "option" : undefined;
}

/** Dashed while it takes what is dragged as another kind than its section; solid under the pointer. */
function dropClass(targets: AddTarget[]): Record<string, boolean> {
  const keys = targets.map(dropKey);
  return {
    "flow-block__branch--open": keys.some((key) => editing?.dropOpenKeys.value.has(key)),
    "flow-block__branch--drop": keys.includes(editing?.dropHoverKey.value ?? ""),
  };
}
</script>

<style scoped>
.flow-block__branch {
  gap: 6px;
  margin-left: 14px;
  padding-left: 14px;
  border-left: 2px solid var(--line);
}

.flow-block__branch-label {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 20px;
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

/* The ⋮ of a branch shows on hover of the branch, always on touch (like a block's) */
.flow-branches__menu {
  width: 24px;
  height: 24px;
  margin: -3px 0;
  font-size: var(--font-size-16);
  opacity: 0;
}

.flow-block__branch:hover > .flow-block__branch-label > .flow-branches__menu,
.flow-branches__menu:focus-visible {
  opacity: 1;
}

@media (hover: none) {
  .flow-branches__menu {
    opacity: 1;
  }
}

/* The two lists of an option, each with its heading */
.flow-branches__list {
  gap: 6px;
  padding: 2px 0 4px;
}

.flow-branches__adds {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-left: 14px;
}

/* Takes the dragged entity although its section may not: a condition inside "Dann". */
.flow-block__branch--open {
  border-radius: var(--radius-md);
  outline: 1px dashed color-mix(in srgb, var(--accent) var(--drop-fit-share), transparent);
  outline-offset: 3px;
}

.flow-block__branch--drop {
  border-radius: var(--radius-md);
  outline: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) var(--drop-here-tint), transparent);
  box-shadow: var(--drop-here-shadow);
  outline-offset: 3px;
}
</style>
