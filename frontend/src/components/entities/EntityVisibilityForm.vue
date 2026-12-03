<template>
  <div class="entity-visibility">
    <div class="entity-visibility__row">
      <div class="entity-visibility__label">
        <span class="field-label">{{ t("visibility.enabled") }}</span>
        <small>{{ t("entity.enabledHint") }}</small>
        <small v-if="enableBlock" class="entity-visibility__block">{{ enableBlock }}</small>
        <small v-else-if="properties.disabledBy === 'integration'">
          {{ t("entity.byIntegration.disabled") }}
        </small>
      </div>
      <label class="entity-visibility__switch">
        <span>{{
          properties.isDisabled ? t("visibility.disabledNow") : t("visibility.enabledNow")
        }}</span>
        <SwitchToggle
          :model-value="!properties.isDisabled"
          :label="t('visibility.enabled')"
          :disabled="isBusy || enableBlock !== null"
          @update:model-value="
            (on: boolean) => (on ? emit('save', { isDisabled: false }) : emit('askDisable'))
          "
        />
      </label>
    </div>

    <div class="entity-visibility__row">
      <div class="entity-visibility__label">
        <span class="field-label">{{ t("visibility.hidden") }}</span>
        <small>{{ t("entity.hiddenHint") }}</small>
        <small v-if="properties.isDisabled">{{ t("entity.hiddenWhileDisabled") }}</small>
        <small v-else-if="properties.hiddenBy === 'integration'">
          {{ t("entity.byIntegration.hidden") }}
        </small>
      </div>
      <label class="entity-visibility__switch">
        <span>{{
          properties.isHidden ? t("visibility.hiddenNow") : t("visibility.visibleNow")
        }}</span>
        <SwitchToggle
          :model-value="properties.isHidden"
          :label="t('visibility.hidden')"
          :disabled="isBusy || properties.isDisabled"
          @update:model-value="(hidden: boolean) => emit('save', { isHidden: hidden })"
        />
      </label>
    </div>

    <div class="entity-visibility__row entity-visibility__row--aliases">
      <div class="entity-visibility__label">
        <span class="field-label">{{ t("visibility.aliases") }}</span>
        <small>{{ t("visibility.aliasesHint") }}</small>
      </div>
      <div class="entity-visibility__aliases">
        <span v-for="alias in properties.aliases" :key="alias" class="entity-visibility__alias">
          {{ alias }}
          <button
            type="button"
            :aria-label="t('visibility.removeAlias', { alias })"
            :title="t('visibility.removeAlias', { alias })"
            :disabled="isBusy"
            @click="saveAliases(properties.aliases.filter((item) => item !== alias))"
          >
            <span class="mdi mdi-close" />
          </button>
        </span>
        <form class="entity-visibility__add" @submit.prevent="addAlias">
          <input
            v-model="draft"
            class="field-input"
            :placeholder="t('visibility.aliasPlaceholder')"
            :aria-label="t('visibility.aliasPlaceholder')"
            :disabled="isBusy"
            maxlength="100"
          />
          <button
            class="btn"
            type="submit"
            :disabled="isBusy || draft.trim() === ''"
            :aria-busy="isBusy && draft.trim() !== ''"
          >
            <span class="mdi mdi-plus" />{{ t("visibility.addAlias") }}
          </button>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import SwitchToggle from "@/components/common/SwitchToggle.vue";
import type { EntityChanges, EntityProperties } from "@/types/entity";

/** Enabled, hidden and aliases of a plain entity: saved right away, like an entry's. */
const props = defineProps<{
  properties: EntityProperties;
  isBusy: boolean;
}>();

const emit = defineEmits<{
  save: [changes: EntityChanges];
  /** Switching off asks first: flows that use it no longer find it. */
  askDisable: [];
}>();

const { t } = useI18n();
const draft = ref("");

/** Why "Aktiviert" cannot be switched on now (its device or integration is off); null when it can. */
const enableBlock = computed((): string | null => {
  const { properties } = props;
  if (!properties.isDisabled || properties.canEnable) return null;
  if (properties.disabledBy === "device")
    return t("entity.enableBlocked.device", { device: properties.deviceName ?? "" });
  return t("entity.enableBlocked.integration");
});

watch(
  () => props.properties.entityId,
  () => (draft.value = ""),
);

function saveAliases(aliases: string[]): void {
  emit("save", { aliases });
}

function addAlias(): void {
  const alias = draft.value.trim();
  if (!alias) return;
  if (!props.properties.aliases.includes(alias)) saveAliases([...props.properties.aliases, alias]);
  draft.value = "";
}
</script>

<style scoped>
.entity-visibility__row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 20px;
  padding: 14px 16px;
  border-top: 1px solid var(--line);
}

.entity-visibility__row:first-child {
  border-top: 0;
}

.entity-visibility__label {
  display: grid;
  flex: 1 1 260px;
  gap: 3px;
}

.entity-visibility__label .field-label {
  margin: 0;
}

.entity-visibility__label small {
  color: var(--faint);
  font-size: 12.5px;
  line-height: 1.4;
}

.entity-visibility__label .entity-visibility__block {
  color: var(--err);
}

.entity-visibility__switch {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  font-size: 13px;
  cursor: pointer;
}

.entity-visibility__aliases {
  display: flex;
  flex: 1 1 320px;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.entity-visibility__alias {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 4px 3px 10px;
  border-radius: 999px;
  background: var(--sunken);
  font-size: 12.5px;
}

.entity-visibility__alias button {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--muted);
  cursor: pointer;
}

.entity-visibility__add {
  display: flex;
  flex: 1 1 240px;
  gap: 6px;
}

.entity-visibility__add .field-input {
  flex: 1;
  min-width: 0;
}
</style>
