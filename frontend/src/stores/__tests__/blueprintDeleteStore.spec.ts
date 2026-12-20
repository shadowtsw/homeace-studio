import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { i18n, type AppLocale } from "@/i18n";
import {
  deleteBlueprint,
  fetchBlueprint,
  fetchBlueprints,
  type BlueprintListRow,
} from "@/services/blueprintsService";
import { useBlueprintDeleteStore } from "@/stores/blueprintDeleteStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";

/** The real service module, for the types of its mocks. */
type Service = typeof import("@/services/blueprintsService");

vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<Service>();

  return {
    ...actual,
    deleteBlueprint: vi.fn<Service["deleteBlueprint"]>(),
    fetchBlueprints: vi.fn<Service["fetchBlueprints"]>(),
    fetchBlueprint: vi.fn<Service["fetchBlueprint"]>(),
  };
});
vi.mock("@/stores/checkupStore", () => ({
  useCheckupStore: () => ({ load: () => Promise.resolve() }),
}));

const row = (changes: Partial<BlueprintListRow> = {}): BlueprintListRow => ({
  domain: "automation",
  path: "homeace/bad.yaml",
  name: "Bad",
  description: "",
  author: "",
  sourceUrl: "",
  inputCount: 1,
  isOwn: true,
  error: null,
  users: [],
  ...changes,
});

/**
 * Switches the language the store speaks. App.vue does this in the app; i18n runs without legacy
 * mode, so its locale is a ref, which its types do not say.
 */
function speak(locale: AppLocale): void {
  (i18n.global.locale as unknown as { value: AppLocale }).value = locale;
}

describe("blueprintDeleteStore (R36-12)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    vi.mocked(deleteBlueprint).mockResolvedValue(undefined);
    vi.mocked(fetchBlueprints).mockResolvedValue([]);
    speak("de");
  });

  it("names how many use it, the users of older versions included, before the click", () => {
    const remover = useBlueprintDeleteStore();

    expect(remover.whyNot(row())).toBeNull();
    expect(remover.whyNot(row({ users: ["automation.a", "automation.b"] }))).toBe(
      "Wird von 2 Automationen benutzt",
    );
    expect(remover.whyNot(row({ domain: "script", users: ["script.a"] }))).toBe(
      "Wird von 1 Skript benutzt",
    );
  });

  it("names automations standing still on a missing older version, before the click (finding 18)", () => {
    const remover = useBlueprintDeleteStore();
    const gone = { path: "homeace/bad_v1.yaml", isMissing: true, copyOf: "homeace/bad.yaml" };
    useBlueprintsStore().allRows = [
      row(),
      row({ ...gone, users: ["automation.a", "automation.b"] }),
      row({ ...gone, domain: "script", users: ["script.a"] }),
    ];

    expect(remover.whyNot(row())).toBe("Wird noch von 2 stillstehenden Automationen gebraucht");
    expect(remover.whyNot(row({ path: "homeace/other.yaml" }))).toBeNull();
  });

  it("speaks Russian with its third plural form", () => {
    speak("ru");
    const remover = useBlueprintDeleteStore();
    const users = (count: number) =>
      row({ users: Array.from({ length: count }, (_, i) => `a.${i}`) });

    expect(remover.whyNot(users(1))).toBe("Используется в 1 автоматизации");
    expect(remover.whyNot(users(3))).toBe("Используется в 3 автоматизациях");
    expect(remover.whyNot(users(5))).toBe("Используется в 5 автоматизациях");
  });

  it("asks only for a file that is there and unused", () => {
    const remover = useBlueprintDeleteStore();

    remover.ask(row({ users: ["automation.a"] }));
    expect(remover.deleting).toBeNull();
    remover.ask(row({ isMissing: true }));
    expect(remover.deleting).toBeNull();
    remover.ask(row());
    expect(remover.deleting?.path).toBe("homeace/bad.yaml");
  });

  it("deletes, closes the open view and drops unsaved changes, then reads the list again", async () => {
    const blueprints = useBlueprintsStore();
    const own = useOwnBlueprintStore();
    const remover = useBlueprintDeleteStore();
    const target = row();
    const other = row({ path: "homeace/kueche.yaml", name: "Küche" });
    blueprints.allRows = [target, other];
    vi.mocked(fetchBlueprints).mockResolvedValue([other]);
    vi.mocked(fetchBlueprint).mockResolvedValue({} as never);
    blueprints.pick(target);
    await blueprints.read(target);
    expect(blueprints.readOf(target)?.status).toBe("ok");
    own.drafts = { "automation:homeace/bad.yaml": {} as never };

    remover.ask(target);
    await remover.confirm();

    expect(deleteBlueprint).toHaveBeenCalledWith(target);
    expect(remover.deleting).toBeNull();
    expect(own.drafts).toEqual({});
    expect(blueprints.selected?.path).toBe("homeace/kueche.yaml");
    expect(blueprints.readOf(target)).toBeNull();
    expect(fetchBlueprints).toHaveBeenCalled();
    expect(useToastStore().toasts.at(-1)?.text).toBe("„Bad“ gelöscht");
  });

  it("keeps the question open with the backend's reason when it refuses", async () => {
    vi.mocked(deleteBlueprint).mockRejectedValue(new Error("in use"));
    const remover = useBlueprintDeleteStore();

    remover.ask(row());
    await remover.confirm();

    expect(remover.deleting?.path).toBe("homeace/bad.yaml");
    expect(useToastStore().toasts.at(-1)?.tone).toBe("error");
    expect(fetchBlueprints).toHaveBeenCalled();
    expect(remover.isBusy).toBe(false);
  });
});
