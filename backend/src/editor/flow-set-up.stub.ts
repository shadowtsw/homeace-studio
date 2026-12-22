import type { FlowSetUp } from "./flow-set-up";

/** For specs that do not enable anything: a set-up that had nothing to do. */
export const flowSetUpStub = (): FlowSetUp =>
  ({
    afterEnabled: () => Promise.resolve(null),
    afterEnabledMany: () => Promise.resolve(new Map()),
  }) as unknown as FlowSetUp;
