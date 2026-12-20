import { ref } from "vue";

type Typing = { field: string; text: string; before: string };

/**
 * The text of a field while it is typed. What it stands for goes into the draft with every key, in
 * its clean form ("Flur " is the name "Flur"); the field keeps the text as typed until it is left,
 * also when the page is drawn anew meanwhile (a save that ends, 0.17.1, counter-review finding 1).
 */
export function useTypedText() {
  const typing = ref<Typing | null>(null);

  /** What a field shows: the text being typed in it, else `kept`. */
  const shown = (field: string, kept: string): string =>
    typing.value?.field === field ? typing.value.text : kept;

  /** Takes a key; answers the text now and the one `kept` from before the typing began. */
  function type({ field, kept, event }: { field: string; kept: string; event: Event }): Typing {
    const before = typing.value?.field === field ? typing.value.before : kept;
    typing.value = { field, text: (event.target as HTMLInputElement).value, before };
    return typing.value;
  }

  /** The field was left: it shows what is kept. */
  function leave(): void {
    typing.value = null;
  }

  return { shown, type, leave };
}
