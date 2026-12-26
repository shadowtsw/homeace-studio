<template>
  <section class="switch-as-settings" data-switch-as-settings>
    <!-- Sections like "Eigenschaften", the way the group helper's tab has them; wide, the kind and
         the switch left, the rest right (docs/ui/layout.md → "Wide screens") -->
    <CardColumns>
      <template #start>
        <section class="switch-as-settings__section">
          <h3 class="switch-as-settings__title">{{ t("switchAs.settings.kind") }}</h3>
          <div class="switch-as-settings__card">
            <span class="switch-as-settings__value">
              <span
                class="mdi"
                :class="kind ? SWITCH_AS_ICON[kind] : 'mdi-toggle-switch-outline'"
              />
              {{ kind ? t(`switchAs.types.${kind}`) : entry.domain }}
            </span>
            <small>{{ t("switchAs.settings.kindFixed") }}</small>
          </div>
        </section>

        <section class="switch-as-settings__section">
          <h3 class="switch-as-settings__title">{{ t("switchAs.settings.switch") }}</h3>
          <div class="switch-as-settings__card">
            <button
              v-if="switchEntity"
              class="switch-as-settings__link"
              type="button"
              data-switch-as-switch
              @click="openSwitch"
            >
              <span class="mdi mdi-toggle-switch-outline" />
              <span>{{ switchEntity.name }}</span>
              <small class="mono">{{ switchId }}</small>
            </button>
            <span v-else class="switch-as-settings__value mono">{{ switchId }}</span>
            <small>{{ switchNote }}</small>
          </div>
        </section>
      </template>

      <template #end>
        <section v-if="kind && canInvert(kind)" class="switch-as-settings__section">
          <h3 class="switch-as-settings__title">{{ t("switchAs.invert") }}</h3>
          <div class="switch-as-settings__card">
            <span class="switch-as-settings__value">
              {{
                entry.switchAs?.invert
                  ? t("switchAs.settings.invertYes", { state: t(`switchAs.invertOn.${kind}`) })
                  : t("detail.no")
              }}
            </span>
            <small>{{ t("switchAs.settings.invertInHa") }}</small>
          </div>
        </section>

        <p class="switch-as-settings__note">
          <span class="mdi mdi-information-outline" />
          <span>{{ t("switchAs.settings.note") }}</span>
        </p>
      </template>
    </CardColumns>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";

import CardColumns from "@/components/common/CardColumns.vue";
import { DETAIL_TAB } from "@/constants/entries";
import { canInvert, isSwitchAsKind, SWITCH_AS_ICON } from "@/constants/switchAs";
import { useDetailTrailStore } from "@/stores/detailTrailStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { Entry } from "@/types/entry";

/**
 * "Einstellungen" of a "Schalter als …" helper: its kind, the switch behind it (a link to its
 * details, "← <helper>" back here) and "Zustand umkehren". Nothing to save: HA fixes them when the
 * helper is made; deleting it shows the switch again.
 */
const props = defineProps<{ entry: Entry }>();

const { t } = useI18n();
const lookups = useLookupsStore();
const trail = useDetailTrailStore();

const kind = computed(() => (isSwitchAsKind(props.entry.domain) ? props.entry.domain : null));
const switchId = computed(() => props.entry.switchAs?.switchId ?? "");
/** Not loaded yet, the switch would look gone. */
onMounted(() => void lookups.loadEntities());

const switchEntity = computed(
  () =>
    [...lookups.entities, ...lookups.disabledEntities].find(
      (entity) => entity.entityId === switchId.value,
    ) ?? null,
);
const switchNote = computed(() => {
  if (!switchEntity.value) {
    return lookups.entities.length > 0 ? t("switchAs.settings.switchMissing") : "";
  }
  return switchEntity.value.isHidden
    ? t("switchAs.settings.switchHidden")
    : t("switchAs.settings.switchVisible");
});

function openSwitch(): void {
  trail.jump({
    from: { entityId: props.entry.entityId, name: props.entry.name, tab: DETAIL_TAB.settings },
    to: switchId.value,
  });
}
</script>

<style scoped>
.switch-as-settings {
  display: grid;
  gap: 24px;
}

.switch-as-settings__section {
  display: grid;
  gap: 10px;
}

/* Like the headings of "Eigenschaften" (EntryProperties) */
.switch-as-settings__title {
  margin: 0;
  font: 700 var(--font-size-15)/1.2 var(--font-display);
}

.switch-as-settings__card {
  display: grid;
  justify-items: start;
  gap: 5px;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.switch-as-settings__card small {
  color: var(--faint);
  font-size: var(--font-size-12);
}

.switch-as-settings__value {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
}

.switch-as-settings__value .mdi,
.switch-as-settings__link .mdi {
  color: var(--kind-helper);
  font-size: var(--font-size-18);
}

/* The hover of the link rows in "Abhängigkeiten", like a group's members */
.switch-as-settings__link {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin: -4px -8px;
  padding: 4px 8px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--fg);
  font: inherit;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.switch-as-settings__link:hover {
  background: var(--sunken);
}

.switch-as-settings__link small {
  font-weight: 400;
}

.switch-as-settings__note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-12-5);
  line-height: 1.45;
}
</style>
