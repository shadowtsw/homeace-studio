// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { EntityOption } from "@/types/editor";

import { usePlainEntityDrag } from "../../dragDrop/usePlainEntityDrag";
import { useGroupMemberDrop } from "../useGroupMemberDrop";

const light = (isDisabled: boolean) =>
  ({ entityId: "light.keller", domain: "light", isDisabled }) as EntityOption;

function signWhileDragging(entity: EntityOption) {
  let drop: ReturnType<typeof useGroupMemberDrop> | undefined;
  mount(
    {
      setup: () => {
        drop = useGroupMemberDrop({
          kind: ref("light"),
          members: ref(["light.flur"]),
          selfId: ref(null),
          add: () => undefined,
        });
        return () => null;
      },
    },
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  usePlainEntityDrag().start(entity);
  return drop!.sign.value;
}

describe("useGroupMemberDrop", () => {
  afterEach(() => usePlainEntityDrag().end());

  it("a disabled entity is refused in grey with its reason (0.17.0, Fund 8)", () => {
    expect(signWhileDragging(light(true))).toEqual({
      text: de.flow.drop.why.disabled,
      isOk: false,
    });
  });

  it("an enabled one of the group's kind joins", () => {
    expect(signWhileDragging(light(false))).toEqual({ text: de.group.drop.add, isOk: true });
  });
});
