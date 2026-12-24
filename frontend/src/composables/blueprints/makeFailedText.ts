import { i18n } from "@/i18n";
import { ApiError } from "@/services/api";
import { useMessagesStore } from "@/stores/messagesStore";

const FLOW_GONE = "FLOW_GONE";

/**
 * Why "Blueprint daraus machen" did not open its page. A flow HA no longer finds is said in the
 * app's own sentence (the one the flow tab shows), not in the backend's, which names the bare
 * entity ID (0.17.3, Fund 113); every other reason stays the backend's.
 */
export function makeFailedText(error: unknown): string {
  if (error instanceof ApiError && error.messageId === FLOW_GONE) return i18n.global.t("flow.gone");

  return useMessagesStore().textFor({
    error,
    fallback: i18n.global.t("blueprints.own.makeFailed"),
  });
}
