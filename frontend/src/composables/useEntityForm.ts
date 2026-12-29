import { computed, ref, watch, type Ref } from "vue";

import { useUnsavedForm } from "@/composables/forms/useUnsavedForm";
import type { EntityChanges, EntityProperties } from "@/types/entity";
import { isFormEdited, type EntryFormValues } from "@/utils/entries/entryForm";
import { isSameThing } from "@/utils/entries/listChanges";
import { isOvertaken } from "@/utils/entries/overtaken";
import { canOwnArea, entityFormChanges, entityFormValuesOf } from "@/utils/entities/entityForm";

type UseEntityFormOptions = {
  properties: Ref<EntityProperties>;
  /**
   * Sends only what the user changed since the form was filled. @returns The entity as HA has it
   * after saving, or null when it did not work (the form keeps what was typed).
   */
  onSave: (changes: EntityChanges) => Promise<EntityProperties | null>;
};

/**
 * The identity form of a plain entity (name, icon, area, labels). Like the entry form, "changed"
 * means changed against what the form was filled from. After saving it takes over HA's answer to
 * exactly that save, never the next message that happens to arrive, so typing on meanwhile is not
 * lost and a refused save keeps the input.
 */
export function useEntityForm({ properties, onSave }: UseEntityFormOptions) {
  const name = ref("");
  const icon = ref("");
  const areaId = ref<string | null>(null);
  const labelIds = ref<string[]>([]);
  const base = ref<EntryFormValues>(entityFormValuesOf(properties.value));
  const isSaving = ref(false);

  const formValues = (): EntryFormValues => ({
    name: name.value,
    icon: icon.value,
    areaId: areaId.value,
    labelIds: labelIds.value,
  });

  function fill(from: EntityProperties): void {
    base.value = entityFormValuesOf(from);
    name.value = base.value.name;
    icon.value = base.value.icon;
    areaId.value = base.value.areaId;
    labelIds.value = [...base.value.labelIds];
  }

  /** Back to what the entity has now. */
  function reset(): void {
    fill(properties.value);
  }

  const isEdited = computed(() => isFormEdited({ form: formValues(), base: base.value }));
  useUnsavedForm(isEdited);
  /** How many labels the entity has in HA as the form knows it: up to that many stay allowed. */
  const labelCountInHa = computed(() => new Set(base.value.labelIds).size);
  /** With this name it may have an area of its own (see `canOwnArea`). */
  const mayOwnArea = computed(() => canOwnArea({ properties: properties.value, name: name.value }));

  /**
   * HA has another name or icon by now than the one that was edited: "Speichern" overwrites it. Not
   * the labels, ticks are applied to the ones it has now. What a save brings back is none of it.
   */
  const isOvertakenInHa = computed(() => {
    if (isSaving.value) return false;
    const now = entityFormValuesOf(properties.value);
    return (["name", "icon"] as const).some((field) =>
      isOvertaken({
        typed: formValues()[field].trim(),
        was: base.value[field].trim(),
        now: now[field].trim(),
      }),
    );
  });

  // Another entity, or news from HA while the user is not editing: the form follows.
  watch(
    properties,
    (next, previous) => {
      const isOther = !previous || !isSameThing(next, previous);
      if (isOther || (!isSaving.value && !isEdited.value)) fill(next);
    },
    { immediate: true },
  );

  async function save(): Promise<void> {
    if (isSaving.value) return;
    const of = properties.value;
    const sent = formValues();
    isSaving.value = true;

    try {
      const saved = await onSave(
        entityFormChanges({ form: sent, base: base.value, properties: properties.value }),
      );
      if (!saved || !isSameThing(saved, of) || !isSameThing(properties.value, of)) return;

      // Typed on while saving: keep that, but compare with what HA has now
      const typedOn = isFormEdited({ form: formValues(), base: sent });
      if (typedOn) base.value = entityFormValuesOf(saved);
      else fill(saved);
    } finally {
      isSaving.value = false;
    }
  }

  return {
    name,
    icon,
    areaId,
    labelIds,
    labelCountInHa,
    isEdited,
    isSaving,
    isOvertakenInHa,
    mayOwnArea,
    reset,
    save,
  };
}
