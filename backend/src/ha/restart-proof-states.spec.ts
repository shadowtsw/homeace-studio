import type { HaConnectionService } from "./ha-connection.service";
import type { HaEntityRegistryEntry } from "./ha.types";
import { RestartProofStates } from "./restart-proof-states";

const YAML = "automation.yaml_without_id";
const REGISTERED = "automation.registered";

/** A HA whose own state and entities the test sets; `config: null`: it does not answer about itself. */
function setup() {
  const ha = { config: { state: "RUNNING" } as object | null, states: [REGISTERED, YAML] };
  const call = jest.fn(({ type }: { type: string }): Promise<unknown> => {
    if (type === "get_states") {
      return Promise.resolve(
        ha.states.map((entity_id) => ({ entity_id, state: "on", attributes: {} })),
      );
    }
    if (type === "config/entity_registry/list") {
      return Promise.resolve([{ entity_id: REGISTERED } as HaEntityRegistryEntry]);
    }
    return ha.config ? Promise.resolve(ha.config) : Promise.reject(new Error("no answer"));
  });
  const reader = new RestartProofStates({ call } as unknown as HaConnectionService);
  const read = async () =>
    Object.fromEntries(
      (await reader.read()).states.map(({ entity_id, state }) => [entity_id, state]),
    );

  return { ha, call, read };
}

describe("RestartProofStates", () => {
  it("keeps an entity without a registry entry while HA starts, as unavailable", async () => {
    const { ha, read } = setup();
    expect(await read()).toEqual({ [REGISTERED]: "on", [YAML]: "on" });

    ha.config = { state: "STARTING" };
    ha.states = [REGISTERED];
    expect(await read()).toEqual({ [REGISTERED]: "on", [YAML]: "unavailable" });
    // Also over several reads, and with its own state as soon as HA has one
    expect(await read()).toEqual({ [REGISTERED]: "on", [YAML]: "unavailable" });
    ha.states = [REGISTERED, YAML];
    expect(await read()).toEqual({ [REGISTERED]: "on", [YAML]: "on" });
  });

  it("lets it go once HA runs without it", async () => {
    const { ha, read } = setup();
    await read();
    ha.config = { state: "NOT_RUNNING" };
    ha.states = [REGISTERED];
    await read();

    ha.config = { state: "RUNNING" };
    expect(await read()).toEqual({ [REGISTERED]: "on" });
    ha.config = { state: "STARTING" };
    expect(await read()).toEqual({ [REGISTERED]: "on" });
  });

  it("leaves a registered one to HA: its list says whether it is still there", async () => {
    const { ha, read } = setup();
    await read();

    ha.config = { state: "STARTING" };
    ha.states = [YAML];
    expect(await read()).toEqual({ [YAML]: "on" });
  });

  it.each([null, { version: "2026.12.3" }])(
    "takes the answer as it is when HA does not say how it is (%p)",
    async (config) => {
      const { ha, read } = setup();
      await read();

      ha.config = config;
      ha.states = [REGISTERED];
      expect(await read()).toEqual({ [REGISTERED]: "on" });
    },
  );

  it("asks HA about itself before the states: only so its answer holds for them", async () => {
    const { call, read } = setup();
    await read();

    const types = call.mock.calls.map(([{ type }]) => type);
    expect(types.indexOf("get_config")).toBeLessThan(types.indexOf("get_states"));
  });
});
