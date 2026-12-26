<template>
  <!-- A page of cards (docs/ui/layout.md → "Wide screens"): what it is and where it lives on the
       left, how it shows, the own note and the status on the right -->
  <CardColumns>
    <template #start>
      <p v-if="!properties.isInRegistry" class="entity-properties__hint">
        <span class="mdi mdi-information-outline" /> {{ t("entity.notInRegistry") }}
      </p>

      <template v-else>
        <section class="entity-properties__section">
          <EntityIdentityForm
            :properties="properties"
            :areas="areas"
            :labels="labels"
            :fallback-icon="fallbackIcon"
            :is-busy="isBusy"
            :save-changes="saveChanges"
          />
          <div class="entity-properties__card entity-properties__entity-id">
            <EntityIdField
              :entry="{ entityId: properties.entityId, name: properties.displayName }"
              :is-busy="isBusy"
              @rename="(preset) => emit('renameId', preset)"
            />
          </div>
        </section>

        <EntityPlaceForm
          class="entity-properties__section"
          :properties="properties"
          :category-path="categoryPath"
          :all-paths="allCategoryPaths"
          :areas="areas"
          :is-busy="isBusy"
          :save-changes="saveChanges"
          @move="(path) => emit('move', path)"
          @device-area="emit('deviceArea')"
        />
      </template>
    </template>

    <template #end>
      <template v-if="properties.isInRegistry">
        <section class="entity-properties__section">
          <h3>{{ t("visibility.title") }}</h3>
          <div class="entity-properties__card">
            <EntityVisibilityForm
              :properties="properties"
              :is-busy="isBusy"
              @save="(changes) => void saveChanges(changes)"
              @ask-disable="emit('askDisable')"
            />
          </div>
        </section>

        <section v-if="hasDisplay || isSwitch" class="entity-properties__section">
          <h3>{{ t("entity.display.title") }}</h3>
          <EntityDisplayForm
            v-if="hasDisplay"
            :properties="properties"
            :state="state"
            :flow-names="flowNames"
            :is-busy="isBusy"
            :save-class="saveChanges"
            :save-display="saveDisplay"
          />
          <!-- "Als Leuchte, Abdeckung … anzeigen …" (HA's switch_as_x), only for switches -->
          <div
            v-if="isSwitch"
            class="entity-properties__card"
            :class="{ 'entity-properties__switch-as': hasDisplay }"
          >
            <SwitchAsSection
              :entity-id="properties.entityId"
              :is-disabled="properties.isDisabled"
              :is-hidden="properties.isHidden"
              :is-busy="isBusy"
              @start="emit('switchAs')"
              @open="(entityId) => emit('openHelper', entityId)"
              @undo="(helper) => emit('undoSwitchAs', helper)"
            />
          </div>
        </section>
      </template>

      <section class="entity-properties__section">
        <h3>{{ t("detail.own") }}</h3>
        <div class="entity-properties__card entity-properties__card--padded">
          <NoteField :note="properties.note" @save="(note) => emit('saveNote', note)" />
        </div>
      </section>

      <section class="entity-properties__section">
        <h3>{{ t("detail.status") }}</h3>
        <dl class="entity-properties__card">
          <div v-for="row in statusRows" :key="row.label" class="entity-properties__row">
            <dt>{{ row.label }}</dt>
            <dd :class="{ mono: row.isMono }">{{ row.value }}</dd>
          </div>
        </dl>
      </section>
    </template>
  </CardColumns>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import CardColumns from "@/components/common/CardColumns.vue";
import EntityIdField from "@/components/entries/detail/EntityIdField.vue";
import NoteField from "@/components/entries/detail/NoteField.vue";
import SwitchAsSection from "@/components/helpers/switchAs/SwitchAsSection.vue";
import { SWITCH_DOMAIN } from "@/constants/switchAs";
import type {
  EntityChanges,
  EntityDisplayChanges,
  EntityProperties,
  RegistryFlagBy,
} from "@/types/entity";
import type { Area, Entry, Label } from "@/types/entry";

import EntityDisplayForm from "./EntityDisplayForm.vue";
import EntityIdentityForm from "./EntityIdentityForm.vue";
import EntityPlaceForm from "./EntityPlaceForm.vue";
import EntityVisibilityForm from "./EntityVisibilityForm.vue";

type StatusRow = { label: string; value: string; isMono?: boolean };

/**
 * The properties tab of a plain entity, in the order of an entry's: identity with the entity ID,
 * place (folder and area), visibility, "Anzeige in Home Assistant" (only where HA offers it), own note, status.
 * Without a registry entry only a hint, the note and the status.
 */
const props = defineProps<{
  properties: EntityProperties;
  /** Its folder; null when none. */
  categoryPath: string | null;
  allCategoryPaths: string[];
  areas: Area[];
  labels: Label[];
  fallbackIcon: string;
  /** Its state as text ("Aus", "21,5 °C"); null while disabled or unknown. */
  stateText: string | null;
  /** Its raw state, for the preview of the decimal places. */
  state: string | null;
  /** Automations and scripts that use it. */
  flowNames: string[];
  isBusy: boolean;
  isTechnicalDetailsVisible: boolean;
  saveChanges: (changes: EntityChanges) => Promise<EntityProperties | null>;
  saveDisplay: (changes: EntityDisplayChanges) => Promise<EntityProperties | null>;
}>();

const emit = defineEmits<{
  move: [path: string | null];
  saveNote: [note: string];
  askDisable: [];
  deviceArea: [];
  renameId: [preset: string | null];
  /** "Als Leuchte, Abdeckung … anzeigen …" */
  switchAs: [];
  /** "Zum Helfer": the helper that shows this switch as a light, cover … */
  openHelper: [entityId: string];
  /** "Wieder als Schalter …": delete that helper. */
  undoSwitchAs: [helper: Entry];
}>();

const { t } = useI18n();

const hasDisplay = computed(() => {
  const { display } = props.properties;
  return (
    display.deviceClassChoices.length > 0 ||
    display.unitChoices.length > 0 ||
    display.unit !== null ||
    display.canSetPrecision
  );
});

/** Only switches can show up in HA as a light, cover …; HA hides them then. */
const isSwitch = computed(() => props.properties.domain === SWITCH_DOMAIN);

const byText = (by: RegistryFlagBy, kind: "disabled" | "hidden"): string =>
  by ? t(`entity.by.${kind}.${by}`) : "";

const statusRows = computed((): StatusRow[] => {
  const { properties } = props;
  const yes = t("detail.yes");
  const no = t("detail.no");
  const rows: StatusRow[] = [
    { label: t("detail.state"), value: props.stateText || t("detail.none") },
    { label: t("entity.device"), value: properties.deviceName ?? t("detail.none") },
    {
      label: t("detail.enabled"),
      value: properties.isDisabled
        ? `${no} (${byText(properties.disabledBy, "disabled")})`.replace(" ()", "")
        : yes,
    },
    {
      label: t("detail.hidden"),
      value: properties.isHidden
        ? `${yes} (${byText(properties.hiddenBy, "hidden")})`.replace(" ()", "")
        : no,
    },
  ];

  if (props.isTechnicalDetailsVisible) {
    rows.push({ label: t("detail.entityId"), value: properties.entityId, isMono: true });
    rows.push({ label: t("detail.domain"), value: properties.domain, isMono: true });
  }
  return rows;
});
</script>

<style scoped>
.entity-properties__hint {
  display: flex;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sunken);
  color: var(--muted);
}

.entity-properties__section h3 {
  margin: 0 0 10px;
  font: 700 var(--font-size-15)/1.2 var(--font-display);
}

.entity-properties__card {
  margin: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

.entity-properties__card--padded {
  padding: 16px;
}

.entity-properties__entity-id,
.entity-properties__switch-as {
  margin-top: 10px;
}

.entity-properties__row {
  display: grid;
  grid-template-columns: minmax(150px, 220px) minmax(0, 1fr);
  gap: 16px;
  padding: 12px 16px;
  border-top: 1px solid var(--line);
}

.entity-properties__row:first-child {
  border-top: 0;
}

.entity-properties__row dt {
  font-weight: 600;
}

.entity-properties__row dd {
  margin: 0;
  overflow-wrap: anywhere;
}

@media (max-width: 820px) {
  .entity-properties__row {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
}
</style>
