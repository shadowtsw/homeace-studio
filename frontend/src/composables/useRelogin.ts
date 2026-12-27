import { useI18n } from "vue-i18n";

import { useAuthStore } from "@/stores/authStore";
import { useToastStore } from "@/stores/toastStore";

/**
 * "Neu anmelden" in HomeAce's own container: HA's page in a new window, the work here stays as it
 * is. Says so when the browser blocked that window.
 */
export function useRelogin(): () => void {
  const { t } = useI18n();
  const auth = useAuthStore();
  const toasts = useToastStore();

  return () => {
    auth.relogin();
    if (auth.isWindowBlocked) toasts.show({ text: t("login.windowBlocked"), tone: "error" });
  };
}
