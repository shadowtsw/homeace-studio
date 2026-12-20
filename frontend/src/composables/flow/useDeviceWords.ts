import { ref } from "vue";

import { fetchDeviceWords } from "@/services/editorService";
import type { DeviceWords } from "@/types/editor";

/**
 * HA's words of device blocks per language and integration, for the editor store: each is loaded
 * once per language (also while a load is on its way). Without them device blocks read "Gerät" and
 * their kind.
 */
export function useDeviceWords() {
  const deviceWords = ref<Record<string, DeviceWords>>({});
  /** Integrations per language whose words are loaded or on their way. */
  const asked = new Map<string, Set<string>>();

  async function loadDeviceWords({
    language,
    domains,
  }: {
    language: string;
    domains: string[];
  }): Promise<void> {
    const known = asked.get(language) ?? new Set<string>();
    const missing = domains.filter((domain) => !known.has(domain));

    if (missing.length === 0) return;

    missing.forEach((domain) => known.add(domain));
    asked.set(language, known);

    try {
      const words = await fetchDeviceWords({ language, domains: missing });
      deviceWords.value = {
        ...deviceWords.value,
        [language]: { ...deviceWords.value[language], ...words },
      };
    } catch (error) {
      // Asked again with the next flow that needs them
      missing.forEach((domain) => known.delete(domain));
      console.error("Loading the words of device blocks failed", error);
    }
  }

  return { deviceWords, loadDeviceWords };
}
