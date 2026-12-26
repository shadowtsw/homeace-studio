import { computed, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { isMultiple } from "@/core/blueprints/import/selectors";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import type { FillCandidates, FillRow } from "@/utils/blueprints/fillCandidates";
import { thingKeyOf, thingWordKey } from "@/utils/blueprints/ingredientText";

const KEY = "blueprints.fill.list.otherKind";

/**
 * The grey line under the search when it found only things of another domain (0.18, owner
 * 26.12.): the list leaves them out, so the line says why. "„CPU Temperature“ ist ein
 * Temperatursensor, gesucht ist ein Bewegungsmelder." Several: the first name and how many more.
 * Without a word for the field, its name: "„CPU“ passt nicht zu „Melder“." Null while the search is
 * empty or something fitting is shown.
 */
export function useOtherKindNote({
  ingredient,
  candidates,
  search,
}: {
  ingredient: Readonly<Ref<Ingredient | null>>;
  candidates: Readonly<Ref<FillCandidates | null>>;
  search: Readonly<Ref<string>>;
}) {
  const { t } = useI18n();
  const fillStore = useBlueprintFillStore();

  /** "ein Temperatursensor" for an entity whose domain has words; null for the rest. */
  function kindOf(row: FillRow): string | null {
    if (row.isDevice || row.isArea) return null;
    const domain = row.id.split(".")[0] ?? "";
    const facts = fillStore.home.entities.find((entity) => entity.entityId === row.id);
    const key = thingKeyOf({ domain, deviceClass: facts?.deviceClass ?? "" });
    return key ? t(key) : null;
  }

  return computed((): string | null => {
    const field = ingredient.value;
    const found = candidates.value;
    const [first] = found?.otherKind ?? [];
    if (!field || !found || !first || !search.value.trim()) return null;
    if (found.here.length > 0 || found.loose.length > 0) return null;
    const count = found.otherKind.length - 1;
    const wordKey = thingWordKey(field);
    if (!wordKey) {
      return count > 0
        ? t(`${KEY}.fieldMore`, { name: first.name, field: field.name, count }, count)
        : t(`${KEY}.field`, { name: first.name, field: field.name });
    }
    const wanted = t(isMultiple(field.selector) ? `${KEY}.wantedMany` : `${KEY}.wanted`, {
      word: t(wordKey),
    });
    if (count > 0) return t(`${KEY}.more`, { name: first.name, wanted, count }, count);
    const kind = kindOf(first);
    return kind
      ? t(`${KEY}.one`, { name: first.name, kind, wanted })
      : t(`${KEY}.plain`, { name: first.name, wanted });
  });
}
