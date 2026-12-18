import { useI18n } from "vue-i18n";

import type { BlockChip, DisplayBlock, FieldLock } from "@/types/editor";
import type { MenuLock } from "@/utils/flow/lockedParts";

/**
 * Why HomeAce leaves something alone (0.17.0, G3), in the words of the app: a formula or an
 * ingredient stands where a click would put a value. Where Home Assistant has an editor for it, the
 * line says so; a blueprint's own flow has none there.
 */
export function useKeptTexts() {
  const { t } = useI18n();

  const inHa = (text: string, isOwnBlueprint: boolean): string =>
    isOwnBlueprint ? text : `${text} ${t("flow.kept.inHa")}`;

  /** The line under "Deaktivieren" or "Beschreibung" while it stands grey. */
  function lockText({ lock, isOwnBlueprint }: { lock: MenuLock; isOwnBlueprint: boolean }): string {
    if (lock.kind === "enabledInput") return t("flow.kept.enabledInput", { name: lock.name });
    return inHa(t(`flow.kept.${lock.kind}`), isOwnBlueprint);
  }

  /** Why a field without an editor is only shown, and a type that needs it stands grey (G7). */
  function fieldLockText({
    lock,
    isOwnBlueprint,
  }: {
    lock: FieldLock;
    isOwnBlueprint: boolean;
  }): string {
    return t(isOwnBlueprint ? `flow.lock.${lock}OwnBlueprint` : `flow.lock.${lock}`);
  }

  /** "das Ziel", "das Ziel und die Daten" */
  function partsOf(chips: BlockChip[]): string {
    const parts = new Set(chips.map((chip) => chip.whole));
    const [first = "", second] = [...parts].map((part) => t(`flow.kept.${part}`));
    return second === undefined ? first : t("flow.kept.both", { first, second });
  }

  /**
   * The lines under a block with a formula for a whole part of it; "Nur lesen:" only where nothing
   * else of it can be changed.
   */
  function wholePartHints({
    block,
    isOwnBlueprint,
  }: {
    block: DisplayBlock;
    isOwnBlueprint: boolean;
  }): string[] {
    const whole = block.chips.filter((chip) => chip.whole !== undefined);
    const isReadOnly = block.readOnly !== undefined;
    const [formula, input] = isReadOnly
      ? (["flow.kept.formulaOnly", "flow.kept.inputOnly"] as const)
      : (["flow.kept.formula", "flow.kept.input"] as const);
    const formulas = whole.filter((chip) => chip.input === undefined);
    const given = whole.filter((chip) => chip.input !== undefined);

    return [
      ...(formulas.length > 0
        ? [inHa(t(formula, { parts: partsOf(formulas) }), isOwnBlueprint)]
        : []),
      ...given.map((chip) => t(input, { name: chip.text, parts: partsOf([chip]) })),
    ];
  }

  return { fieldLockText, lockText, wholePartHints };
}
