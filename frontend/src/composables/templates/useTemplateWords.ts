import { computed, ref, watch, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { fetchTemplateWords, type TemplateWords } from "@/services/templateHelpersService";
import { deviceClassLabel } from "@/utils/entities/entityDisplay";

/** HA's words per language, loaded once per page; a failed load is asked again next time. */
const loaded = ref<Record<string, TemplateWords>>({});
const loading = new Map<string, Promise<void>>();

function load(language: string): Promise<void> {
  const running = loading.get(language);
  if (running) return running;

  const request = fetchTemplateWords(language)
    .then((words) => {
      loaded.value = { ...loaded.value, [language]: words };
    })
    .catch((error: unknown) => {
      loading.delete(language);
      console.error("Loading HA's words for template helpers failed", error);
    });
  loading.set(language, request);

  return request;
}

/** "total_increasing" → "Total increasing": what is left when HA has no word. */
const plain = (key: string): string => {
  const text = key.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export type TemplateWordsApi = {
  words: ComputedRef<TemplateWords | null>;
  /** HA's label of a field of the form ("Zustand", "Maßeinheit"), else `fallback`. */
  field: (name: string, fallback: string) => string;
  deviceClass: (kind: "sensor" | "binary_sensor", key: string) => string;
  stateClass: (key: string) => string;
};

/**
 * HA's own words for a template helper's form in the UI language ("HAs Wörter für HAs Dinge"):
 * fields, device classes, state classes. Until they are there (or when HA has none), the app's own
 * words or the key stand in.
 */
export function useTemplateWords(): TemplateWordsApi {
  const { t, locale } = useI18n();
  const words = computed(() => loaded.value[locale.value] ?? null);

  watch(locale, (language) => void load(language), { immediate: true });

  return {
    words,
    field: (name, fallback) => words.value?.fields[name] ?? fallback,
    deviceClass: (kind, key) =>
      words.value?.deviceClasses[kind][key] ?? deviceClassLabel({ t, deviceClass: key }),
    stateClass: (key) => words.value?.stateClasses[key] ?? plain(key),
  };
}
