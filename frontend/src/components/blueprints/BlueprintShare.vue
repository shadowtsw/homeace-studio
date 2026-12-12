<template>
  <section v-if="row && recipe" class="blueprint-share" data-blueprint-share>
    <header class="blueprint-share__head">
      <button class="blueprint-share__crumb" type="button" data-share-back @click="share.close()">
        <span class="mdi mdi-arrow-left" />{{ row.name }}
      </button>
      <div class="blueprint-share__kicker">{{ t("nav.blueprints") }}</div>
      <h1>{{ t("blueprints.share.title") }}</h1>
    </header>

    <div class="blueprint-share__scroll">
      <div class="blueprint-share__body">
        <!-- Wide: the checks left, what goes out and what stays right (docs/ui/layout.md → "Wide
             screens") -->
        <CardColumns>
          <template #start>
            <!-- Before it goes out: what belongs to this home, each one decided (owner 11.12., q. 2) -->
            <section class="blueprint-share__section" data-share-bits>
              <h2>{{ t("blueprints.share.beforeTitle") }}</h2>
              <p v-if="rows.length === 0" class="blueprint-share__note" data-share-none>
                <span class="mdi mdi-check-circle-outline" />
                <span>
                  <b>{{ t("blueprints.share.noneTitle") }}</b>
                  {{ t("blueprints.share.noneText") }}
                </span>
              </p>
              <template v-else>
                <p class="blueprint-share__hint">{{ t("blueprints.share.beforeHint") }}</p>
                <ul class="blueprint-share__bits">
                  <li
                    v-for="item in rows"
                    :key="item.id"
                    class="blueprint-share__bit"
                    :class="{ 'blueprint-share__bit--open': !item.isKept }"
                    :data-share-bit="item.kind"
                    :data-share-kept="item.isKept || undefined"
                  >
                    <div class="blueprint-share__bit-main">
                      <span class="mdi" :class="item.icon" />
                      <div class="blueprint-share__bit-text">
                        <b>{{ item.title }}</b>
                        <code v-if="item.value">{{ item.value }}</code>
                        <small>{{ item.where }}</small>
                      </div>
                      <div class="blueprint-share__bit-actions">
                        <template v-if="item.isKept">
                          <span class="blueprint-share__kept">
                            <span class="mdi mdi-check" />{{ t("blueprints.share.kept") }}
                          </span>
                          <button
                            type="button"
                            class="btn btn--sm"
                            data-share-undo
                            @click="share.undo(item.id)"
                          >
                            {{ t("blueprints.share.undo") }}
                          </button>
                        </template>
                        <template v-else>
                          <button
                            v-if="item.jumpLabel"
                            type="button"
                            class="btn btn--sm"
                            data-share-jump
                            @click="item.target && share.jumpTo(item.target)"
                          >
                            {{ item.jumpLabel }}
                          </button>
                          <button
                            type="button"
                            class="btn btn--sm"
                            data-share-keep
                            @click="share.keep(item.id)"
                          >
                            {{ t("blueprints.share.keep") }}
                          </button>
                        </template>
                      </div>
                    </div>
                    <!-- A key let go on purpose: said plainly, in the line, no window (question 9) -->
                    <p
                      v-if="item.isKept && item.isStrong"
                      class="blueprint-share__note blueprint-share__note--err"
                      data-share-key-warning
                    >
                      <span class="mdi mdi-key-alert-outline" />
                      <span>{{ t("blueprints.share.keyWarning") }}</span>
                    </p>
                  </li>
                </ul>
              </template>
            </section>
          </template>

          <template #end>
            <!-- What goes out: the file's text, only to read; lines with an open finding framed -->
            <section class="blueprint-share__section" data-share-text>
              <h2>{{ t("blueprints.share.goesTitle") }}</h2>
              <!-- The card "Identität" as it goes out, empty fields said as empty (owner 11.12., q. A) -->
              <dl class="blueprint-share__fields" data-share-fields>
                <template v-for="field in IDENTITY_FIELDS" :key="field">
                  <dt>{{ t(`blueprints.share.fields.${field}`) }}</dt>
                  <dd :data-share-field="field" :class="{ 'is-empty': !recipe[field] }">
                    {{ recipe[field] || t("blueprints.share.empty") }}
                  </dd>
                </template>
              </dl>
              <!-- Clipboard closed (HA over http): the text below is selected for Ctrl+C (question 7) -->
              <p
                v-if="isClipboardClosed"
                class="blueprint-share__note blueprint-share__note--info"
                data-share-clipboard-closed
              >
                <span class="mdi mdi-clipboard-alert-outline" />
                <span>{{ t("blueprints.share.clipboardClosed") }}</span>
              </p>
              <CodeEditor
                ref="codeEditor"
                :model-value="text"
                :language="CODE_LANGUAGE.yaml"
                :label="t('blueprints.share.goesTitle')"
                :rows="14"
                :marked-lines="openLines"
                is-read-only
              />
            </section>

            <!-- What stays at home: nothing left out silently -->
            <section class="blueprint-share__section" data-share-stays>
              <h2>{{ t("blueprints.share.staysTitle") }}</h2>
              <ul class="blueprint-share__stays">
                <li>{{ t("blueprints.share.staysFile", { file: fileName }) }}</li>
                <li v-if="olderCount > 0">
                  {{ t("blueprints.share.staysOlder", { count: olderCount }, olderCount) }}
                </li>
                <li>{{ t("blueprints.share.staysFlows") }}</li>
              </ul>
            </section>
          </template>
        </CardColumns>

        <p
          v-if="share.check.status === 'refused'"
          class="blueprint-share__note blueprint-share__note--err"
          data-share-refused
        >
          <span class="mdi mdi-shield-alert-outline" />
          <span>
            <b>{{ t("blueprints.share.refusedTitle") }}</b>
            {{ refusedText }}
          </span>
        </p>
        <p
          v-else-if="share.check.status === 'failed'"
          class="blueprint-share__note blueprint-share__note--err"
        >
          <span class="mdi mdi-alert-circle-outline" />
          <span>{{
            messages.textFor({ error: share.check.error, fallback: t("errors.actionFailed") })
          }}</span>
        </p>
        <p v-else class="blueprint-share__shield" :data-share-check="share.check.status">
          <span class="mdi mdi-shield-outline" />{{
            share.check.status === "ok"
              ? t("blueprints.share.shieldDone")
              : t("blueprints.share.shieldChecking")
          }}
        </p>
      </div>
    </div>

    <footer class="blueprint-share__footer">
      <span class="blueprint-share__why" data-share-why>{{ blockedText }}</span>
      <button
        class="btn"
        type="button"
        :disabled="blockedText !== ''"
        :title="blockedText || undefined"
        data-share-copy
        @click="copy"
      >
        <span class="mdi mdi-content-copy" />{{ t("blueprints.share.copy") }}
      </button>
      <button
        class="btn btn--primary"
        type="button"
        :disabled="blockedText !== ''"
        :title="blockedText || undefined"
        data-share-export
        @click="exportFile"
      >
        <span class="mdi mdi-download-outline" />{{ t("blueprints.share.export") }}
      </button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import CardColumns from "@/components/common/CardColumns.vue";
import CodeEditor from "@/components/common/CodeEditor.vue";
import { CODE_LANGUAGE } from "@/components/common/codeEditor/codeLanguage";
import { useRecipeFlow } from "@/composables/blueprints/useRecipeFlow";
import {
  PRIVATE_IN,
  PRIVATE_KIND,
  privateBitsIn,
  type PrivateBit,
  type PrivateKind,
} from "@/core/blueprints/privateBits";
import { sharedFileName, sharedText } from "@/core/blueprints/share";
import { useBlueprintShareStore } from "@/stores/blueprintShareStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import { refusalText } from "@/utils/blueprints/gateProblemText";
import { fixedPlacesIn } from "@/utils/blueprints/ownPlaces";
import { linesOf, shareTargetOf, type ShareTarget } from "@/utils/blueprints/shareBits";
import { downloadText } from "@/utils/downloadText";
import { plainCopy } from "@/utils/plainCopy";

/**
 * "Blueprint teilen" (0.17, dummy version 85, owner 11.12.): the mirror of "Blueprint holen". What
 * belongs to this home is listed first and each one decided; the text that goes out is shown; what
 * stays is said; the text goes through the check of "Blueprint holen" before it can be copied or
 * exported. The saved state is shared, never a draft (the button waits for saving).
 */
const { t } = useI18n();
const share = useBlueprintShareStore();
const blueprints = useBlueprintsStore();
const versions = useBlueprintVersionsStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const codeEditor = useTemplateRef("codeEditor");
const isClipboardClosed = ref(false);

const BLUEPRINT_FILE_TYPE = "application/yaml";
const IDENTITY_FIELDS = ["name", "description", "author", "sourceUrl"] as const;
/** The "So mitgeben" of the findings past the list's limit, all at once. */
const HIDDEN_ID = "hidden";

const KIND_ICON: Record<PrivateKind, string> = {
  entity: "mdi-shape-outline",
  device: "mdi-devices",
  area: "mdi-texture-box",
  floor: "mdi-home-floor-1",
  label: "mdi-label-outline",
  person: "mdi-account-outline",
  zone: "mdi-map-marker-radius-outline",
  phone: "mdi-cellphone",
  webhook: "mdi-webhook",
  url: "mdi-link-variant",
  coordinates: "mdi-crosshairs-gps",
  secret: "mdi-key-alert-outline",
};

const row = computed(() => {
  const selected = blueprints.selected;
  return selected && share.open && blueprintKey(selected) === share.open.key ? selected : null;
});
const recipe = computed(() => {
  const read = blueprints.readOf(row.value);
  // A plain copy: the core copies trees with structuredClone, which a reactive proxy breaks
  return read?.status === "ok" && read.view.checked.isOk
    ? plainCopy(read.view.checked.recipe)
    : null;
});
const text = computed(() => (recipe.value ? sharedText(recipe.value) : ""));
const fileName = computed(() => sharedFileName(row.value?.path ?? ""));
const found = computed(() =>
  recipe.value ? privateBitsIn(recipe.value) : { bits: [], hiddenCount: 0 },
);

// Another blueprint chosen meanwhile, or this one gone: the page closes
watch(
  () => (blueprints.selected ? blueprintKey(blueprints.selected) : null),
  (key) => {
    if (share.open && key !== share.open.key) share.close();
  },
);
// A new saved state (saved in another tab): decided and checked anew
watch(text, (now) => {
  if (now) share.showText(now);
});

const { displayFlow } = useRecipeFlow(recipe);
const fixedPlaces = computed(() => (displayFlow.value ? fixedPlacesIn(displayFlow.value) : []));

type BitRow = {
  id: string;
  kind: PrivateKind | typeof HIDDEN_ID;
  icon: string;
  title: string;
  value: string;
  where: string;
  isKept: boolean;
  isStrong: boolean;
  target: ShareTarget | null;
  jumpLabel: string;
  lines: number[];
};

const rows = computed<BitRow[]>(() => {
  const list = found.value.bits.map((bit): BitRow => {
    const target = shareTargetOf({ bit, fixedPlaces: fixedPlaces.value, flow: displayFlow.value });
    return {
      id: bit.id,
      kind: bit.kind,
      icon: KIND_ICON[bit.kind],
      title: t(`blueprints.share.kind.${bit.kind}`),
      value: bit.value,
      where: whereText(bit),
      isKept: share.kept.has(bit.id),
      isStrong: bit.isStrong,
      target: target.kind === "none" ? null : target,
      jumpLabel: jumpLabelOf(target),
      lines: linesOf(text.value, bit.value),
    };
  });
  const hidden = found.value.hiddenCount;
  if (hidden > 0) {
    list.push({
      id: HIDDEN_ID,
      kind: HIDDEN_ID,
      icon: "mdi-dots-horizontal",
      title: t("blueprints.share.hidden", { count: hidden }, hidden),
      value: "",
      where: t("blueprints.share.hiddenWhere"),
      isKept: share.kept.has(HIDDEN_ID),
      isStrong: false,
      target: null,
      jumpLabel: "",
      lines: [],
    });
  }
  return list;
});

const openRows = computed(() => rows.value.filter((item) => !item.isKept));
const openLines = computed(() => [...new Set(openRows.value.flatMap((item) => item.lines))]);

function jumpLabelOf(target: ShareTarget): string {
  if (target.kind === "ingredient" || target.kind === "fixed") {
    return t("blueprints.share.toIngredient");
  }
  return target.kind === "step" ? t("blueprints.share.toStep") : "";
}

function whereText(bit: PrivateBit): string {
  const where = bit.where;
  const nameOf = (key: string) =>
    recipe.value?.ingredients.find((item) => item.key === key)?.name ?? key;
  if (where.in === PRIVATE_IN.default) {
    return t("blueprints.share.where.default", { name: nameOf(where.ingredient) });
  }
  if (where.in === PRIVATE_IN.words) {
    if (!where.ingredient) return t(`blueprints.share.where.blueprint.${where.field}`);
    return t(`blueprints.share.where.ingredient.${where.field}`, {
      name: nameOf(where.ingredient),
    });
  }
  if (bit.isFormula) return t("blueprints.share.where.formula");
  if (bit.kind === PRIVATE_KIND.phone) return t("blueprints.share.where.notify");
  return t("blueprints.share.where.flow");
}

const olderCount = computed(() => {
  const read = row.value ? versions.readOf(row.value) : null;
  const count = read?.status === "ok" ? read.view.versions.length : 0;
  return Math.max(0, count - 1);
});

const refusedText = computed(() =>
  share.check.status === "refused" ? refusalText({ problems: share.check.problems, t }) : "",
);

/** Why copying and exporting wait; "" when they may go (question 2: grey with the reason). */
const blockedText = computed(() => {
  const open = openRows.value.length;
  if (open > 0) return t("blueprints.share.openCount", { count: open }, open);
  if (share.check.status === "checking") return t("blueprints.share.waitCheck");
  if (share.check.status !== "ok") return t("blueprints.share.waitRefused");
  return "";
});

async function copy(): Promise<void> {
  if (blockedText.value) return;
  try {
    await navigator.clipboard.writeText(text.value);
    isClipboardClosed.value = false;
    toasts.show({ text: t("blueprints.share.copied") });
  } catch {
    // No error: the clipboard is missing over plain http; the text is selected for Ctrl+C instead
    isClipboardClosed.value = true;
    codeEditor.value?.selectAll();
  }
}

function exportFile(): void {
  if (blockedText.value) return;
  downloadText({ text: text.value, fileName: fileName.value, type: BLUEPRINT_FILE_TYPE });
  toasts.show({ text: t("blueprints.share.exported", { file: fileName.value }) });
}
</script>

<style scoped>
.blueprint-share {
  container: blueprint-detail / inline-size;
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.blueprint-share__head {
  flex: none;
  padding: 14px 28px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.blueprint-share__crumb {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 0 0 6px -6px;
  padding: 2px 6px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.blueprint-share__crumb:hover {
  background: var(--hover);
  color: var(--fg);
}

.blueprint-share__kicker {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.blueprint-share__head h1 {
  margin: 1px 0 0;
  font: 700 26px/1.15 var(--font-display);
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.blueprint-share__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.blueprint-share__body {
  display: grid;
  gap: 18px;
  padding: 18px 28px 60px;
}

.blueprint-share__section {
  display: grid;
  gap: 10px;
  min-width: 0;
}

.blueprint-share__section h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}

.blueprint-share__hint,
.blueprint-share__shield {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

.blueprint-share__shield {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
}

.blueprint-share__bits {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.blueprint-share__bit {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
}

/* Not decided yet: framed in the accent color all round (no stripe), like its lines in the text */
.blueprint-share__bit--open {
  border-color: var(--accent);
}

.blueprint-share__bit-main {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 10px;
}

.blueprint-share__bit-main > .mdi {
  color: var(--muted);
  font-size: 18px;
  line-height: 20px;
}

.blueprint-share__bit-text {
  display: grid;
  flex: 1 1 220px;
  gap: 2px;
  min-width: 0;
}

.blueprint-share__bit-text code {
  overflow-wrap: anywhere;
  font-family: var(--font-mono);
  font-size: 12.5px;
}

.blueprint-share__bit-text small {
  color: var(--muted);
  font-size: 12px;
}

.blueprint-share__bit-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.blueprint-share__kept {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ok);
  font-size: 12.5px;
  font-weight: 600;
}

.blueprint-share__note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--fg);
  font-size: 13px;
  line-height: 1.45;
}

.blueprint-share__note .mdi {
  color: var(--muted);
}

.blueprint-share__note--err {
  border-color: var(--err);
}

.blueprint-share__note--err .mdi {
  color: var(--err);
}

.blueprint-share__note--info {
  border-color: var(--accent);
}

.blueprint-share__fields {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 4px 14px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  font-size: 13px;
}

.blueprint-share__fields dt {
  color: var(--muted);
  font-weight: 600;
}

.blueprint-share__fields dd {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.blueprint-share__fields dd.is-empty {
  color: var(--faint);
}

.blueprint-share__stays {
  margin: 0;
  padding-left: 18px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.6;
}

.blueprint-share__footer {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 28px;
  border-top: 1px solid var(--line);
  background: var(--surface);
}

.blueprint-share__why {
  flex: 1;
  min-width: 0;
  color: var(--muted);
  font-size: 13px;
}

@media (max-width: 820px) {
  .blueprint-share__head,
  .blueprint-share__body,
  .blueprint-share__footer {
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }
}
</style>
