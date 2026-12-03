import { useI18n } from "vue-i18n";

import {
  useRequiredFields,
  type Focusable,
  type RequiredField,
} from "@/composables/forms/useRequiredFields";
import type { GroupKind, GroupSettings } from "@/constants/groupHelpers";

type Focus = () => Focusable | null | undefined;

export type UseGroupRequiredFieldsOptions = {
  /** The name of a new group; left out in the settings of an existing one. */
  name?: () => string;
  kind: () => GroupKind | null;
  settings: () => GroupSettings | null;
  /** Where the cursor goes per field; "kind" only for a new group. */
  focus: { name?: Focus; kind?: Focus; type: Focus };
};

/**
 * The required fields of a group helper, the same in "Neuer Helfer → Gruppe", the draft from
 * "+ Neu" and the settings tab: the name and "Art der Gruppe" of a new one, and the "Typ" of a
 * sensor group (Home Assistant needs it to combine the values).
 */
export function useGroupRequiredFields({
  name,
  kind,
  settings,
  focus,
}: UseGroupRequiredFieldsOptions) {
  const { t } = useI18n();

  return useRequiredFields(() => {
    const fields: RequiredField[] = [];
    if (name) {
      fields.push({
        key: "name",
        label: t("helper.name"),
        isEmpty: name().trim() === "",
        focusTarget: focus.name,
      });
    }
    if (focus.kind) {
      fields.push({
        key: "kind",
        label: t("group.kindOfNew"),
        isEmpty: kind() === null,
        focusTarget: focus.kind,
      });
    }
    if (kind() === "sensor") {
      fields.push({
        key: "type",
        label: t("group.type"),
        isEmpty: !settings()?.type,
        focusTarget: focus.type,
      });
    }
    return fields;
  });
}
