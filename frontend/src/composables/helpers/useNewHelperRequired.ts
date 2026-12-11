import { computed, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useRequiredFields, type Focusable } from "@/composables/forms/useRequiredFields";
import { useGroupRequiredFields } from "@/composables/groups/useGroupRequiredFields";
import type { HelperSettings, HelperType } from "@/constants/helpers";
import { isSettingEmpty, REQUIRED_HELPER_SETTINGS } from "@/utils/helperSettings";
import type { NewGroupDraft } from "@/utils/newGroupDraft";

type Focus = () => Focusable | null | undefined;

type UseNewHelperRequiredOptions = {
  part: Ref<"helper" | "group" | "template">;
  name: Ref<string>;
  type: Ref<HelperType>;
  settings: Ref<HelperSettings>;
  group: Ref<NewGroupDraft>;
  focus: {
    name: Focus;
    /** The input of a helper setting. */
    setting: (key: string) => Focusable | null | undefined;
    kind: Focus;
    type: Focus;
  };
};

/**
 * What "Neuen Helfer anlegen" still needs, for whichever part is shown: a helper type (its name and
 * what Home Assistant needs for the type, min and max, options), a group (name, "Art der Gruppe",
 * the "Typ" of a sensor group) or a template (only its name; a missing formula is named like a
 * wrong value).
 */
export function useNewHelperRequired(options: UseNewHelperRequiredOptions) {
  const { part, name, type, settings, group, focus } = options;
  const { t } = useI18n();

  const nameField = () => ({
    key: "name",
    label: t("helper.name"),
    isEmpty: name.value.trim() === "",
    focusTarget: focus.name,
  });

  const helperRequired = useRequiredFields(() => [
    nameField(),
    ...(REQUIRED_HELPER_SETTINGS[type.value] ?? []).map((key) => ({
      key,
      label: t(`helper.fields.${key}`),
      isEmpty: isSettingEmpty(settings.value, key),
      focusTarget: () => focus.setting(key),
    })),
  ]);
  const groupRequired = useGroupRequiredFields({
    name: () => name.value,
    kind: () => group.value.kind,
    settings: () => group.value.settings,
    focus: { name: focus.name, kind: focus.kind, type: focus.type },
  });
  const templateRequired = useRequiredFields(() => [nameField()]);

  /** Whichever part is shown: a helper type, a group or a template. */
  const shown = () =>
    ({ helper: helperRequired, group: groupRequired, template: templateRequired })[part.value];
  const required = {
    isComplete: computed(() => shown().isComplete.value),
    openLabels: computed(() => shown().openLabels.value),
    isMarked: (key: string) => shown().isMarked(key),
    check: () => shown().check(),
  };
  const missingSettings = computed(() =>
    (REQUIRED_HELPER_SETTINGS[type.value] ?? []).filter(helperRequired.isMarked),
  );

  return { required, helperRequired, groupRequired, templateRequired, missingSettings };
}
