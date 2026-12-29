import { i18n } from "@/i18n";
import { useSurroundingsStore } from "@/stores/surroundingsStore";
import { MDI_PACK, parseHaIcon } from "@/utils/haIcon";

/**
 * HomeAce's own container shows no icon packs: their scripts belong to HA's page. This says so where
 * such an icon would be, instead of only showing the fallback. Null for every other icon and
 * everywhere but in the container.
 *
 * @example packLeftOutText("phu:wallbox") // "„phu:wallbox“ kommt aus dem Icon-Paket „phu“. …"
 */
export function packLeftOutText(icon: string | null | undefined): string | null {
  if (!useSurroundingsStore().container) return null;

  const parsed = parseHaIcon(icon);
  if (!parsed || parsed.pack === MDI_PACK) return null;

  return i18n.global.t("icons.packLeftOut", { icon: icon?.trim() ?? "", pack: parsed.pack });
}
