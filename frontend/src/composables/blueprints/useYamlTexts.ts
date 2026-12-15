import { computed, ref } from "vue";

/** A value typed as YAML: `checking` until the backend answered, then taken or refused. */
export type YamlText = {
  text: string;
  state: "checking" | "ok" | "refused";
  /** Why it was refused, in words. */
  problem?: string;
};

/**
 * Values typed as YAML (0.17 point 6), by ingredient key: the text as typed and whether the
 * backend took it. Saving waits while one is being read or was refused.
 */
export function useYamlTexts() {
  const yamlTexts = ref<Record<string, YamlText>>({});

  /** A YAML text as typed and how far it got; null forgets it (the value shows as YAML again). */
  function setYamlText(key: string, next: YamlText | null): void {
    const texts = { ...yamlTexts.value };
    if (next) texts[key] = next;
    else delete texts[key];
    yamlTexts.value = texts;
  }

  /** Drops every typed YAML text (the values were discarded). */
  function forgetYamlTexts(): void {
    yamlTexts.value = {};
  }

  /** Keys whose YAML is still being read or was refused: saving waits for them. */
  const yamlOpen = computed(() =>
    Object.entries(yamlTexts.value)
      .filter(([, text]) => text.state !== "ok")
      .map(([key]) => key),
  );

  return { yamlTexts, setYamlText, forgetYamlTexts, yamlOpen };
}
