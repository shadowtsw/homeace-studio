// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import type { DisplayBlock } from "@/types/editor";

import { useFlowBranches } from "../useFlowBranches";

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

window.CSS ??= {} as typeof CSS;
window.CSS.escape ??= (value: string) => value;
Element.prototype.scrollIntoView ??= () => undefined;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("a new option flashes (review F3)", () => {
  it("finds the new option of a place's steps by the block's id, which carries the place's prefix", async () => {
    // A lane's steps have `slot:<key>:` in their ids already; the page has the same id
    document.body.innerHTML = `<div data-block-id="slot:k:actions.0"><div data-branch-new="option"></div></div>`;
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    const { addBranch } = useFlowBranches({
      openMenu: vi.fn<() => void>(),
      emitChange: vi.fn<() => void>(),
    });

    addBranch({
      block: { id: "slot:k:actions.0" } as DisplayBlock,
      add: { kind: "option", number: 2, listPath: ["actions", 0, "choose"] },
    });
    await nextTick();

    expect(document.querySelector("[data-branch-new]")?.classList.contains("is-flashing")).toBe(
      true,
    );
    expect(scrolled).toHaveBeenCalled();
  });
});
