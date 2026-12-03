import { useI18n } from "vue-i18n";

import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { olderHaWord } from "@/utils/flow/olderHaWords";
import { attributeName, madeUpName, type AttributeText } from "@/utils/flow/stateWords";

import { useStateWords } from "./useStateWords";

/**
 * The name of an attribute in HA's words ("Lüftermodus"). What every entity can have ("Symbol") HA's own
 * UI names, so those names are ours: as the newest HA has them, or as the HA it runs against still has them.
 */
export function useAttributeText(): AttributeText {
  const { t, te } = useI18n();
  const lookup = useStateWords();
  const settings = useSettingsStore();
  const editor = useEditorStore();

  return ({ attribute, of }) => {
    const name = attributeName({ attribute, of, lookup: lookup.value });
    if (name !== null) return name;

    const key = `flow.attributes.${attribute}`;
    const language = settings.locale;
    const haVersion = editor.catalogs[language]?.haVersion;
    const older = olderHaWord({ language, key, haVersion });
    if (older !== null) return older;

    return te(key) ? t(key) : madeUpName(attribute);
  };
}
