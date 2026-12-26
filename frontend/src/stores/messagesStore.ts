import { defineStore } from "pinia";
import { ref } from "vue";

import { i18n } from "@/i18n";
import { ApiError, NO_ANSWER_ERROR_ID } from "@/services/api";
import { fetchMessageCatalog } from "@/services/messagesService";
import { withStepTitle } from "@/utils/blueprints/stepParam";
import { fillPlaceholders } from "@/utils/text";

/**
 * Texts for backend message IDs (docs/api.md, GET /api/messages).
 * The backend owns these texts; UI texts live in vue-i18n.
 */
export const useMessagesStore = defineStore("messages", () => {
  const catalog = ref<Record<string, string>>({});

  async function load(language: string): Promise<void> {
    try {
      catalog.value = await fetchMessageCatalog(language);
    } catch (error) {
      // Without a catalog, errors still show the built-in fallback text.
      console.error("Loading the message catalog failed", error);
    }
  }

  /**
   * Text for an error, with placeholders like {path} filled in; a step as its block's title.
   */
  function textFor({ error, fallback }: { error: unknown; fallback: string }): string {
    if (!(error instanceof ApiError)) return fallback;
    // Built into the frontend: HomeAce stopped waiting, the backend never answered
    if (error.messageId === NO_ANSWER_ERROR_ID) return i18n.global.t("common.busy.noAnswer");

    const template = catalog.value[error.messageId];

    const params = withStepTitle(error.data?.params ?? {});
    return template ? fillPlaceholders({ template, params }) : fallback;
  }

  return { catalog, load, textFor };
});
