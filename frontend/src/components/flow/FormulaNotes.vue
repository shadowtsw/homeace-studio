<template>
  <!-- One room kept while typing, so the window never grows: a trigger reads it, only a fixed value
       then (0.17.3, Fund 84); a thing of this home stands fixed in a blueprint's formula, every
       automation reads exactly that one (Fund 95); what an action does while an entity is out
       (0.18). Two kinds at once get more lines, longer ones scroll -->
  <div class="formula-notes" :class="{ 'formula-notes--tall': isTwoKinds }" data-formula-notes>
    <p
      v-if="use.variables?.isEarly"
      class="formula-notes__line"
      :class="{ 'is-hidden': fixedOnly.length === 0 }"
      data-formula-fixed-only
    >
      {{ fixedOnlyText }}
    </p>
    <template v-if="use.isSent">
      <p v-for="line in outageLines" :key="line" class="formula-notes__line" data-formula-outage>
        {{ line }}
      </p>
    </template>
    <p v-if="use.variables" class="formula-notes__line" data-formula-fixed-thing>
      {{ fixedThingText }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useAttributeText } from "@/composables/texts/useAttributeText";
import { SHARED_ENTITIES } from "@/core/entityId";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { FormulaUse } from "@/types/flowChips";
import { outageOf, type FormulaOutage } from "@/utils/templates/formulaOutage";
import { entityIdsIn } from "@/utils/templates/formulaPatterns";

/** What to know about a formula beside its result, under it in the formula window. */
const props = defineProps<{
  formula: string;
  /** The ingredients the formula reads right now, by name. */
  inputs: string[];
  /** Where it stands: what a blueprint's may read, what an action does with it. */
  use: FormulaUse;
}>();

const { t } = useI18n();
const lookups = useLookupsStore();
const attributeText = useAttributeText();

const names = computed(
  () => new Map(lookups.entities.map((entity) => [entity.entityId, entity.name])),
);

/** Ingredients a trigger reads: they take no helper then, only a fixed value. */
const fixedOnly = computed(() => (props.use.variables?.isEarly ? props.inputs : []));
const fixedOnlyText = computed(() => {
  const quoted = fixedOnly.value.map((name) => t("blueprints.own.quoted", { name }));
  return t(
    "flow.formula.fixedOnly",
    { names: quoted.join(", ") },
    Math.max(fixedOnly.value.length, 1),
  );
});

/**
 * Entities of this home the formula names, in a blueprint: every automation from it reads exactly
 * those, and where it is shared they do not exist (Fund 95). `sun.sun` and `zone.home` every home has.
 */
const fixedThingText = computed(() => {
  if (!props.use.variables) return "";
  const fixed = entityIdsIn(props.formula).filter(
    (id) => names.value.has(id) && !SHARED_ENTITIES.has(id),
  );
  if (fixed.length === 0) return "";
  const quoted = fixed.map((id) => t("blueprints.own.quoted", { name: names.value.get(id) ?? id }));
  return t("flow.formula.fixedThing", { names: quoted.join(", ") }, fixed.length);
});

const outageLines = computed(() => outageOf(props.formula, props.use).map(outageText));
/** A blueprint's formula has its own lines beside those of an action, a trigger's two of them. */
const isTwoKinds = computed(() => {
  const { variables, isSent } = props.use;
  return Boolean(variables && (isSent || variables.isEarly));
});

function outageText(outage: FormulaOutage): string {
  const value = outage.kind === "default" ? outage.value : "";
  if (!("entityId" in outage)) return t("flow.formula.outage.default", { value });

  const { kind, entityId, attribute: key } = outage;
  const name = names.value.get(entityId) ?? entityId;
  if (key === undefined) return t(`flow.formula.outage.${kind}`, { name });

  const attribute = attributeText({ attribute: key, of: { entityIds: [entityId] } });
  return t(`flow.formula.attributeOutage.${kind}`, { name, attribute, value });
}
</script>

<style scoped>
/* Three lines from the start (five for two kinds), longer ones scroll: the window keeps its size */
.formula-notes {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 2px;
  height: calc(3 * 1.4em);
  overflow: auto;
  font-size: var(--font-size-12);
  line-height: 1.4;
}

.formula-notes--tall {
  height: calc(5 * 1.4em);
}

.formula-notes__line {
  margin: 0;
  color: var(--muted);
}

/* The room is kept by the notes: an empty line takes none of it */
.formula-notes__line.is-hidden,
.formula-notes__line:empty {
  display: none;
}
</style>
