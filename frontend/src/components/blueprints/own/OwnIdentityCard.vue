<template>
  <!-- One card like "Identität" of a new automation (docs/ui/layout.md → "Edit fields") -->
  <FormSection :title="t('detail.identity')" data-own-identity>
    <FormField
      v-slot="{ field }"
      :label="t('blueprints.own.title')"
      :hint="tagHint(recipe.name)"
      is-required
    >
      <input
        ref="nameInput"
        v-bind="field"
        :value="recipe.name"
        class="field-input"
        :class="{ 'is-missing': isNameMarked }"
        :aria-invalid="isNameMarked || undefined"
        :disabled="isDisabled"
        :maxlength="IDENTITY_MAX_LENGTH.name"
        autocomplete="off"
        data-own-name
        @input="set('name', $event)"
      />
    </FormField>
    <FormField
      v-slot="{ field }"
      :label="t('blueprints.own.blueprintDescription')"
      :hint="tagHint(recipe.description)"
    >
      <input
        v-bind="field"
        :value="recipe.description"
        class="field-input"
        :placeholder="t('blueprints.own.optionalWord')"
        :disabled="isDisabled"
        :maxlength="IDENTITY_MAX_LENGTH.description"
        autocomplete="off"
        data-own-description
        @input="set('description', $event)"
      />
    </FormField>
    <!-- Never filled in by HomeAce (no HA user name): only what the owner types (question 6) -->
    <FormField
      v-slot="{ field }"
      :label="t('blueprints.own.author')"
      :hint="tagHint(recipe.author) ?? t('blueprints.own.authorHint')"
      is-half
    >
      <input
        v-bind="field"
        :value="recipe.author"
        class="field-input"
        :placeholder="t('blueprints.own.optionalWord')"
        :disabled="isDisabled"
        :maxlength="IDENTITY_MAX_LENGTH.author"
        autocomplete="off"
        data-own-author
        @input="set('author', $event)"
      />
    </FormField>
    <!-- http(s) only; what is cut off before saving is said while typing, not after -->
    <FormField
      v-slot="{ field }"
      :label="t('blueprints.own.source')"
      :hint="sourceHint"
      :problem="isSourceInvalid ? t('blueprints.own.sourceInvalid') : undefined"
      is-half
    >
      <input
        v-bind="field"
        :value="recipe.sourceUrl"
        class="field-input"
        :class="{ 'is-invalid': isSourceInvalid }"
        :aria-invalid="isSourceInvalid || undefined"
        :placeholder="t('blueprints.own.sourcePlaceholder')"
        :disabled="isDisabled"
        :maxlength="IDENTITY_MAX_LENGTH.sourceUrl"
        inputmode="url"
        autocomplete="off"
        spellcheck="false"
        data-own-source
        @input="set('sourceUrl', $event)"
      />
    </FormField>
  </FormSection>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import { useTagHint } from "@/composables/blueprints/useTagHint";
import { IDENTITY_MAX_LENGTH, ownSourceUrl } from "@/core/blueprints/recipe/identity";
import {
  useOwnBlueprintStore,
  type IdentityField,
  type OwnDraft,
} from "@/stores/ownBlueprintStore";

/**
 * "Identität" of an own blueprint (0.17, owner 11.12., sharing question A): name, short explanation,
 * author and source link, in "Blueprint daraus machen" and on the page of every own blueprint.
 * Saved through the save line like every change (a new version); the file keeps its name.
 */
const props = withDefaults(
  defineProps<{ draft: OwnDraft; isDisabled?: boolean; isNameMarked?: boolean }>(),
  { isDisabled: false, isNameMarked: false },
);

const { t } = useI18n();
const own = useOwnBlueprintStore();
const nameInput = useTemplateRef("nameInput");
/** Saving drops a real HTML tag: said under the field while typing (finding 13 v2). */
const tagHint = useTagHint();

const recipe = computed(() => props.draft.recipe);
const storedSource = computed(() => ownSourceUrl(recipe.value.sourceUrl));
const isSourceInvalid = computed(() => storedSource.value === null);
/** User, password, query or fragment typed: the stored link is named before saving. */
const sourceHint = computed(() => {
  const stored = storedSource.value;
  if (stored === null) return undefined;
  if (stored !== "" && stored !== recipe.value.sourceUrl.trim()) {
    return t("blueprints.own.sourceStored", { url: stored });
  }
  return t("blueprints.own.sourceHint");
});

function set(field: IdentityField, event: Event): void {
  own.editIdentity(props.draft, field, (event.target as HTMLInputElement).value);
}

defineExpose({ focusName: () => nameInput.value?.focus(), nameInput });
</script>
