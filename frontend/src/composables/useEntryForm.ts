import { computed, ref, watch, type Ref } from "vue";

import { useUnsavedForm } from "@/composables/forms/useUnsavedForm";
import type { Entry, EntryChanges } from "@/types/entry";
import { isSameThing } from "@/utils/entries/listChanges";
import { isOvertaken } from "@/utils/entries/overtaken";
import {
  entryFormChanges,
  entryFormValuesOf,
  isFormEdited,
  type EntryFormValues,
} from "@/utils/entries/entryForm";

type UseEntryFormOptions = {
  entry: Ref<Entry>;
  /** Gets only what the user changed since the form was filled. */
  onSave: (changes: EntryChanges) => void;
};

type SentValues = Partial<Pick<EntryFormValues, "name" | "icon" | "areaId">>;

type ShowsHaOptions<T> = {
  /** The form's value, trimmed for text. */
  typed: T;
  /** The field in the entry the form was filled from. */
  was: T;
  /** The field in the new entry. */
  now: T;
  /** What the last "Speichern" sent for it; undefined when nothing waits for HA. */
  sent: T | undefined;
};

/**
 * Whether a field shows HA's value after a new entry: when the user did not touch it, or when HA
 * changed it while the form still holds what was saved (the save came back, maybe rewritten).
 */
function showsHa<T>({ typed, was, now, sent }: ShowsHaOptions<T>): boolean {
  return typed === was || (now !== was && typed === sent);
}

/**
 * The properties form of an entry: name, icon, area and labels. "Changed" always means what the
 * user typed, never a difference HA got elsewhere meanwhile, so saving cannot undo something that
 * changed elsewhere while the form was open.
 */
export function useEntryForm({ entry, onSave }: UseEntryFormOptions) {
  const name = ref("");
  const icon = ref("");
  const areaId = ref<string | null>(null);
  const labelIds = ref<string[]>([]);

  /** What the form was filled from. */
  const base = ref<EntryFormValues>(entryFormValuesOf(entry.value));

  const formValues = (): EntryFormValues => ({
    name: name.value,
    icon: icon.value,
    areaId: areaId.value,
    labelIds: labelIds.value,
  });

  /**
   * What the last "Speichern" sent (trimmed, as {@link isFormEdited} compares), until HA changes
   * that field. Lets a save come back rewritten by HA without staying "changed".
   */
  let sent: SentValues = {};
  /** Typed by the user, and HA has another one by now: `base` follows HA (as in `usePlaceForm`). */
  const overtaken = ref({ name: false, icon: false });

  /** Fills the form from the entry; runs when another entry opens, or on "Zurücksetzen". */
  function reset(): void {
    base.value = entryFormValuesOf(entry.value);
    name.value = base.value.name;
    icon.value = base.value.icon;
    areaId.value = base.value.areaId;
    labelIds.value = [...base.value.labelIds];
    sent = {};
    overtaken.value = { name: false, icon: false };
  }

  /**
   * The same entry anew (a save coming back, a live update, a change elsewhere, also a new entity ID),
   * field by field: what the user has not touched shows HA now, and so does a field HA changed while it still
   * holds what was saved (HA may rewrite it: spaces trimmed, a cleared icon becomes the entity's
   * own). What they typed otherwise stays, and is a change only where HA has something else. Ticked
   * and unticked labels stay on top of HA's labels now. Never "the next entry is the saved one": HA
   * may refuse a save and send nothing, or answer late while the user types on (both lost the
   * typing before).
   */
  function takeOver(): void {
    const now = entryFormValuesOf(entry.value);
    const was = base.value;
    if (
      showsHa({ typed: name.value.trim(), was: was.name.trim(), now: now.name, sent: sent.name })
    ) {
      name.value = now.name;
    }
    if (
      showsHa({ typed: icon.value.trim(), was: was.icon.trim(), now: now.icon, sent: sent.icon })
    ) {
      icon.value = now.icon;
    }
    for (const field of ["name", "icon"] as const) {
      const typed = (field === "name" ? name : icon).value.trim();
      const inHa = now[field].trim();
      const isOwnSave = inHa === sent[field];
      if (typed === inHa) overtaken.value[field] = false;
      else if (!isOwnSave && isOvertaken({ typed, was: was[field].trim(), now: inHa }))
        overtaken.value[field] = true;
    }
    if (showsHa({ typed: areaId.value, was: was.areaId, now: now.areaId, sent: sent.areaId })) {
      areaId.value = now.areaId;
    }
    const ticked = labelIds.value.filter((id) => !was.labelIds.includes(id));
    const unticked = was.labelIds.filter((id) => !labelIds.value.includes(id));
    labelIds.value = [
      ...now.labelIds.filter((id) => !unticked.includes(id)),
      ...ticked.filter((id) => !now.labelIds.includes(id)),
    ];
    // A field HA changed is answered: typing the same again later is the user's, not the save's.
    if (now.name !== was.name) delete sent.name;
    if (now.icon !== was.icon) delete sent.icon;
    if (now.areaId !== was.areaId) delete sent.areaId;
    base.value = now;
  }

  watch(
    entry,
    (next, previous) => {
      if (previous && isSameThing(next, previous)) takeOver();
      else reset();
    },
    { immediate: true },
  );

  const isDirty = computed(() => isFormEdited({ form: formValues(), base: base.value }));
  useUnsavedForm(isDirty);
  // Back to what HA has: what is typed next is typed knowing it
  watch([name, icon], () => {
    if (name.value.trim() === base.value.name.trim()) overtaken.value.name = false;
    if (icon.value.trim() === base.value.icon.trim()) overtaken.value.icon = false;
  });
  /** "Speichern" overwrites a name or icon that was given meanwhile (Fund 153). */
  const isOvertakenInHa = computed(() => overtaken.value.name || overtaken.value.icon);
  /** How many labels the entry has in HA as the form knows it: up to that many stay allowed. */
  const labelCountInHa = computed(() => new Set(base.value.labelIds).size);

  /**
   * Sends only what the user changed since the form was filled, so a save never undoes a change
   * made elsewhere meanwhile; ticked and unticked labels are applied to the labels the entry has now.
   */
  function save(): void {
    sent = { name: name.value.trim(), icon: icon.value.trim(), areaId: areaId.value };
    onSave(
      entryFormChanges({
        form: formValues(),
        base: base.value,
        currentLabelIds: entry.value.labels.map((label) => label.labelId),
      }),
    );
  }

  return { name, icon, areaId, labelIds, labelCountInHa, isDirty, isOvertakenInHa, reset, save };
}
