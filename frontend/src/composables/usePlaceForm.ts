import { computed, ref, watch, type Ref } from "vue";

import { useUnsavedForm } from "@/composables/forms/useUnsavedForm";
import { useAreasStore } from "@/stores/areasStore";
import { cleanFolderPath } from "@/utils/categories/categoryPath";
import { isSameThing, type Listed } from "@/utils/entries/listChanges";
import { isOvertaken } from "@/utils/entries/overtaken";

/** Value of "+ Neuer Bereich …" in the area field; never saved. */
export const NEW_AREA = "__new_area__";

/** What the card "Ort" holds: the folder path ("" = none) and the area. */
export type PlaceValues = { folder: string; areaId: string | null };

/** What "Speichern" in "Ort" sends: only what the user changed; a null folder takes it out. */
export type PlaceChanges = { categoryPath?: string | null; areaId?: string | null };

type UsePlaceFormOptions = {
  /** Whose place it is; another one fills the form anew, a new entity ID of the same does not. */
  of: Ref<Pick<Listed, "entityId" | "registryId">>;
  /** Folder and area as HA has them now. */
  values: Ref<PlaceValues>;
  onSave: (changes: PlaceChanges) => void | Promise<void>;
};

/**
 * The card "Ort" in the properties (0.17): folder and area, saved together with "Speichern"
 * instead of moving at once. Like the identity form, "changed" means what the user picked: a
 * field they did not touch follows HA (a drag in the list, a move elsewhere), and so does one HA
 * changed while it still holds what was saved. What they picked otherwise stays. Folder paths are
 * compared cleaned on both sides: a category HA keeps as "Haus / Terrasse" is no change by itself.
 */
export function usePlaceForm({ of, values, onSave }: UsePlaceFormOptions) {
  const folder = ref("");
  const areaId = ref<string | null>(null);
  const base = ref<PlaceValues>({ ...values.value });
  const isSaving = ref(false);
  /** What the last "Speichern" sent, until HA changes that field. */
  let sent: Partial<PlaceValues> = {};
  /** Picked by the user, and HA has another one by now than when they picked: `base` follows HA. */
  const overtaken = ref({ folder: false, areaId: false });

  function reset(): void {
    base.value = { ...values.value };
    folder.value = base.value.folder;
    areaId.value = base.value.areaId;
    sent = {};
    overtaken.value = { folder: false, areaId: false };
  }

  function takeOver(): void {
    const now = values.value;
    const was = base.value;
    const typed = cleanFolderPath(folder.value);
    if (
      typed === cleanFolderPath(was.folder) ||
      (now.folder !== was.folder && typed === sent.folder)
    ) {
      folder.value = now.folder;
    }
    if (
      areaId.value === was.areaId ||
      (now.areaId !== was.areaId && areaId.value === sent.areaId)
    ) {
      areaId.value = now.areaId;
    }
    const folders = { was: cleanFolderPath(was.folder), now: cleanFolderPath(now.folder) };
    if (isOvertaken({ typed: cleanFolderPath(folder.value), ...folders }))
      overtaken.value.folder = true;
    if (isOvertaken({ typed: areaId.value, was: was.areaId, now: now.areaId }))
      overtaken.value.areaId = true;
    if (now.folder !== was.folder) delete sent.folder;
    if (now.areaId !== was.areaId) delete sent.areaId;
    base.value = { ...now };
  }

  watch(of, (next, previous) => !(previous && isSameThing(next, previous)) && reset(), {
    immediate: true,
  });
  watch(
    () => [values.value.folder, values.value.areaId],
    () => takeOver(),
  );

  // "+ Neuer Bereich …" opens the area dialog and keeps the previous pick until the new area exists
  const areasStore = useAreasStore();
  watch(areaId, (next, previous) => {
    if (next !== NEW_AREA) return;
    areaId.value = previous;
    areasStore.startCreate((area) => (areaId.value = area.areaId));
  });

  const changes = computed((): PlaceChanges => {
    const result: PlaceChanges = {};
    const typed = cleanFolderPath(folder.value);
    if (typed !== cleanFolderPath(base.value.folder))
      result.categoryPath = typed === "" ? null : typed;
    if (areaId.value !== base.value.areaId) result.areaId = areaId.value;
    return result;
  });

  const isEdited = computed(() => Object.keys(changes.value).length > 0);
  // Back to what HA has: the next pick is made knowing it
  watch(changes, (now) => {
    if (now.categoryPath === undefined) overtaken.value.folder = false;
    if (now.areaId === undefined) overtaken.value.areaId = false;
  });
  /** "Speichern" overwrites a folder or area that was given meanwhile. */
  const isOvertakenInHa = computed(
    () => !isSaving.value && (overtaken.value.folder || overtaken.value.areaId),
  );
  useUnsavedForm(isEdited);

  async function save(): Promise<void> {
    if (isSaving.value || !isEdited.value) return;
    const sending = changes.value;
    sent = { folder: cleanFolderPath(folder.value), areaId: areaId.value };
    isSaving.value = true;

    try {
      await onSave(sending);
    } finally {
      isSaving.value = false;
    }
  }

  return { folder, areaId, isEdited, isSaving, isOvertakenInHa, reset, save };
}
