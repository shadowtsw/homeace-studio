import { HttpException } from "@nestjs/common";

import { MAX_PARALLEL_CHECKS } from "../blueprints.constants";
import type { BlueprintCheck } from "./blueprint-check";
import { BlueprintCheckerService } from "./blueprint-checker.service";

const REFUSED: BlueprintCheck = { isOk: false, problems: [] };

describe("BlueprintCheckerService", () => {
  /** A checker whose checks wait until `release` is called. */
  function heldChecker() {
    const waiting: Array<() => void> = [];
    const checker = new BlueprintCheckerService(
      () => new Promise<BlueprintCheck>((resolve) => waiting.push(() => resolve(REFUSED))),
    );
    return { checker, release: () => waiting.splice(0).forEach((done) => done()) };
  }

  it("refuses a text from outside while its places are taken", async () => {
    const { checker, release } = heldChecker();
    const held = Array.from({ length: MAX_PARALLEL_CHECKS }, () => checker.check({ text: "a" }));

    await expect(checker.check({ text: "b" })).rejects.toBeInstanceOf(HttpException);
    release();
    await Promise.all(held);

    const again = checker.check({ text: "c" });
    release();
    await expect(again).resolves.toEqual(REFUSED);
  });

  it("still opens installed blueprints and own recipes while texts from outside take all places", async () => {
    const { checker, release } = heldChecker();
    const held = Array.from({ length: MAX_PARALLEL_CHECKS }, () => checker.check({ text: "a" }));

    const installed = checker.check({ tree: {} });
    const own = checker.check({ recipe: {} });
    release();
    await expect(installed).resolves.toEqual(REFUSED);
    await expect(own).resolves.toEqual(REFUSED);
    await Promise.all(held);
  });

  it("still opens installed blueprints while recipes take all their places", async () => {
    const { checker, release } = heldChecker();
    const held = Array.from({ length: MAX_PARALLEL_CHECKS }, () => checker.check({ recipe: {} }));

    await expect(checker.check({ recipe: {} })).rejects.toBeInstanceOf(HttpException);
    const installed = checker.check({ tree: {} });
    release();
    await expect(installed).resolves.toEqual(REFUSED);
    await Promise.all(held);
  });
});
