import { useI18n } from "vue-i18n";

import { useToastStore } from "@/stores/toastStore";

type SceneLeftOut = {
  /** "„PIN“ bleibt, wie es ist: …" for the devices left out; undefined without any. */
  textOf: (deviceIds: readonly string[]) => string | undefined;
  /** A message of its own, when nothing else is to be told. */
  tell: (deviceIds: readonly string[]) => void;
  /** The same for an edit during a preview, once per device: a slider sends many. */
  tellNew: (deviceIds: readonly string[]) => void;
  /** The next trial names them again. */
  forget: () => void;
};

/** Tells which devices a preview left as they are (`leftOut` of `previewScene`). */
export function useSceneLeftOut({
  nameOf,
}: {
  nameOf: (deviceId: string) => string;
}): SceneLeftOut {
  const { t, locale } = useI18n();
  const toasts = useToastStore();
  const named = new Set<string>();

  function textOf(deviceIds: readonly string[]): string | undefined {
    if (deviceIds.length === 0) return undefined;

    deviceIds.forEach((id) => named.add(id));
    const names = deviceIds.map((id) => t("common.quoted", { text: nameOf(id) }));
    const list = new Intl.ListFormat(locale.value, { type: "conjunction" }).format(names);
    return t("scene.toast.leftOut", { names: list }, deviceIds.length);
  }

  function tell(deviceIds: readonly string[]): void {
    const text = textOf(deviceIds);
    if (text) toasts.show({ text, tone: "info", isLong: true });
  }

  function tellNew(deviceIds: readonly string[]): void {
    tell(deviceIds.filter((id) => !named.has(id)));
  }

  return { textOf, tell, tellNew, forget: () => named.clear() };
}
