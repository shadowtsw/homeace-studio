import { computed, onScopeDispose, shallowReactive, type Ref } from "vue";

/**
 * The open forms with an own "Speichern" whose changes no draft store keeps per entry: the cards under
 * "Eigenschaften" and the theme editor. They count themselves, so nobody has to know them all.
 */
const openForms = shallowReactive(new Set<Readonly<Ref<boolean>>>());

/** Something typed or picked in an open form is not saved yet (`useUnsavedWork` counts it). */
export const hasUnsavedForm = computed(() => [...openForms].some((isEdited) => isEdited.value));

/** Counts this form's changes as unsaved work until it is saved, reset or closed. */
export function useUnsavedForm(isEdited: Readonly<Ref<boolean>>): void {
  openForms.add(isEdited);
  // Outside a component (unit tests) nothing closes
  onScopeDispose(() => openForms.delete(isEdited), true);
}
