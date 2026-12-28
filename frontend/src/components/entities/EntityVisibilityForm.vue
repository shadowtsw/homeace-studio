<template>
  <!-- Settings that apply at once: a row each, text left, control right (SettingsRow, the same
       as an entry's "Sichtbarkeit" and the settings window) -->
  <div class="entity-visibility">
    <MissingNote
      class="entity-visibility__blocked"
      :labels="[]"
      :reason="lock.shown.value"
      data-blocked-reason
    />
    <SettingsRow :title="t('visibility.enabled')" :hint="t('entity.enabledHint')">
      <template #below>
        <small v-if="enableBlock" class="entity-visibility__note entity-visibility__block">
          {{ enableBlock }}
        </small>
        <small v-else-if="properties.disabledBy === 'integration'" class="entity-visibility__note">
          {{ t("entity.byIntegration.disabled") }}
        </small>
      </template>
      <label class="entity-visibility__switch">
        <span>{{
          properties.isDisabled ? t("visibility.disabledNow") : t("visibility.enabledNow")
        }}</span>
        <SwitchToggle
          :model-value="!properties.isDisabled"
          :label="t('visibility.enabled')"
          :disabled="isBusy || enableBlock !== null"
          @update:model-value="
            (on: boolean) =>
              lock.run(() => (on ? emit('save', { isDisabled: false }) : emit('askDisable')))
          "
        />
      </label>
    </SettingsRow>

    <SettingsRow :title="t('visibility.hidden')" :hint="t('entity.hiddenHint')">
      <template #below>
        <small v-if="properties.isDisabled" class="entity-visibility__note">
          {{ t("entity.hiddenWhileDisabled") }}
        </small>
        <small v-else-if="properties.hiddenBy === 'integration'" class="entity-visibility__note">
          {{ t("entity.byIntegration.hidden") }}
        </small>
      </template>
      <label class="entity-visibility__switch">
        <span>{{
          properties.isHidden ? t("visibility.hiddenNow") : t("visibility.visibleNow")
        }}</span>
        <SwitchToggle
          :model-value="properties.isHidden"
          :label="t('visibility.hidden')"
          :disabled="isBusy || properties.isDisabled"
          @update:model-value="
            (hidden: boolean) => lock.run(() => emit('save', { isHidden: hidden }))
          "
        />
      </label>
    </SettingsRow>

    <SettingsRow :title="t('visibility.aliases')" :hint="t('visibility.aliasesHint')">
      <template #below>
        <VisibilityAliases
          :aliases="properties.aliases"
          :is-busy="isBusy"
          :owner-id="properties.entityId"
          :blocked-by="lock.reason.value"
          @save="(aliases) => emit('save', { aliases })"
        />
      </template>
    </SettingsRow>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import VisibilityAliases from "@/components/entries/detail/VisibilityAliases.vue";
import SettingsRow from "@/components/settings/SettingsRow.vue";
import { useEntitySaveLock } from "@/composables/entities/useEntitySaveLock";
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

/** Until HA has answered about a state from before (docs/features/detail-cache.md). */
const lock = useEntitySaveLock(() => props.properties.entityId);

/** Why "Aktiviert" cannot be switched on now (its device or integration is off); null when it can. */
const enableBlock = computed((): string | null => {
  const { properties } = props;
  if (!properties.isDisabled || properties.canEnable) return null;
  if (properties.disabledBy === "device")
    return t("entity.enableBlocked.device", { device: properties.deviceName ?? "" });
  return t("entity.enableBlocked.integration");
});
</script>

<style scoped>
.entity-visibility {
  display: grid;
}

.entity-visibility__blocked {
  margin: 12px 16px 0;
}

.entity-visibility__note {
  display: block;
  margin-top: 2px;
  color: var(--faint);
  font-size: var(--font-size-12);
  line-height: 1.4;
}

.entity-visibility__note.entity-visibility__block {
  color: var(--err);
}

.entity-visibility__switch {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  font-size: var(--font-size-13);
  cursor: pointer;
}
</style>
