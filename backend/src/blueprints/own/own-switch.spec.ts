import { emptyRecipe } from "../../core/blueprints/recipe/recipe";
import { switchStaying, type SwitchDeps } from "./own-switch";
import type { JudgedUser } from "./own-users";

const MAIN = "homeace/x.yaml";
const COPY = "homeace/x_v1.yaml";
const user: JudgedUser = {
  entityId: "automation.a",
  input: {},
  stored: {},
  missing: [],
  unused: [],
  unknownKinds: [],
  refusal: null,
  why: null,
  stuck: null,
  lostAsks: [],
};

/** One automation that stays, on an HA that refuses to delete the copy `busy` times. */
function setup({ busy, hadCopy = false }: { busy: number; hadCopy?: boolean }) {
  let left = busy;
  const remove = jest.fn(() => {
    left -= 1;
    return left >= 0 ? Promise.reject(new Error("in use")) : Promise.resolve();
  });
  const pause = jest.fn(() => Promise.resolve());
  const logger = { warn: jest.fn() };
  const deps: SwitchDeps = {
    copies: { write: () => Promise.resolve(COPY), remove },
    editor: {
      moveToBlueprint: jest.fn().mockResolvedValue(undefined),
      getBlueprintUse: () =>
        Promise.resolve({ kind: "automation", path: COPY, input: {}, stored: {} }),
    },
    checks: { refusalOf: () => Promise.resolve(null) },
    logger,
    pause,
  };
  const version = { number: 1, at: "", note: "", recipe: emptyRecipe("automation") };
  const switched = () =>
    switchStaying(deps, {
      staying: [user],
      history: { domain: "automation", path: MAIN, versions: [version] },
      version: hadCopy ? { ...version, copyPath: COPY } : version,
      language: "en",
    });
  return { switched, remove, pause, logger };
}

describe("taking back what was switched (0.17.2, Fund 74)", () => {
  it("waits until HA lets go of the copy before deleting it", async () => {
    const { switched, remove, pause } = setup({ busy: 2 });
    const takeBack = await switched();
    await takeBack();
    expect(remove).toHaveBeenCalledTimes(3);
    expect(remove).toHaveBeenLastCalledWith({ domain: "automation", path: MAIN, copyPath: COPY });
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it("gives up after a few tries and says so in the log; the copy stays on record", async () => {
    const { switched, remove, logger } = setup({ busy: 99 });
    const takeBack = await switched();
    await takeBack();
    expect(remove).toHaveBeenCalledTimes(5);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it("never deletes a copy that was there before", async () => {
    const { switched, remove } = setup({ busy: 0, hadCopy: true });
    const takeBack = await switched();
    await takeBack();
    expect(remove).not.toHaveBeenCalled();
  });
});
