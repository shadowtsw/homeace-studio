import type { HaConnectionService } from "../../ha/ha-connection.service";
import { HaRestError, type HaRestService } from "../../ha/ha-rest.service";
import { HaGroupsRepository } from "./ha-groups.repository";

const FLOW_ID = "0123456789abcdef0123456789abcdef";
const ENTRY_ID = "01JDXQ2V3W4X5Y6Z7A8B9C0D1E";

function setup() {
  const post = jest
    .fn<Promise<unknown>, [{ path: string; body: unknown }]>()
    .mockResolvedValue({ type: "form" });
  const remove = jest.fn().mockResolvedValue(undefined);
  const call = jest.fn().mockResolvedValue([]);
  const rest = { post, delete: remove } as unknown as HaRestService;
  const ha = { call } as unknown as HaConnectionService;

  return { repository: new HaGroupsRepository(ha, rest), post, remove, call };
}

describe("HaGroupsRepository", () => {
  it("starts a new group always with HA's integration 'group', nothing from outside", async () => {
    const { repository, post } = setup();

    await repository.startCreate();

    expect(post).toHaveBeenCalledWith({
      path: "config/config_entries/flow",
      body: { handler: "group" },
    });
  });

  it("goes on in a dialog by its ID only, and opens the options of an entry by its ID only", async () => {
    const { repository, post } = setup();

    await repository.continueCreate({ flowId: FLOW_ID, body: { next_step_id: "light" } });
    await repository.openOptions(ENTRY_ID);
    await repository.submitOptions({ flowId: FLOW_ID, body: { entities: [] } });

    expect(post.mock.calls.map(([options]) => options.path)).toEqual([
      `config/config_entries/flow/${FLOW_ID}`,
      "config/config_entries/options/flow",
      `config/config_entries/options/flow/${FLOW_ID}`,
    ]);
    expect(post.mock.calls[1]?.[0]).toMatchObject({ body: { handler: ENTRY_ID } });
  });

  it("refuses IDs that are none of HA's before anything is sent", async () => {
    const { repository, post, remove } = setup();
    const bad = [
      "../entry/x",
      "abc",
      `${FLOW_ID}\n`,
      "01M8W68ZPA19HBZKB1644X8ME",
      "01M8W68ZPA19HBZKB1644X8M%2F",
    ];

    for (const flowId of bad) {
      await expect(repository.continueCreate({ flowId, body: {} })).rejects.toThrow();
      await expect(repository.closeOptions(flowId)).rejects.toThrow();
    }
    for (const entryId of ["..", "a/b", "x".repeat(25), "%2F" + "a".repeat(26)]) {
      await expect(repository.deleteEntry(entryId)).rejects.toThrow();
      await expect(repository.openOptions(entryId)).rejects.toThrow();
    }
    expect(post).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("takes HA's flow IDs as they are today (ULIDs) and as they were (32 hex characters)", async () => {
    const { repository, post } = setup();

    await repository.continueCreate({ flowId: "01M8W68ZPA19HBZKB1644X8MEX", body: {} });
    await repository.submitOptions({ flowId: FLOW_ID, body: {} });

    expect(post.mock.calls.map(([options]) => options.path)).toEqual([
      "config/config_entries/flow/01M8W68ZPA19HBZKB1644X8MEX",
      `config/config_entries/options/flow/${FLOW_ID}`,
    ]);
  });

  it("closes a dialog, and takes one that is closed already as done", async () => {
    const { repository, remove } = setup();
    remove.mockRejectedValueOnce(new HaRestError(404, "not found"));

    await expect(repository.closeCreate(FLOW_ID)).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith(`config/config_entries/flow/${FLOW_ID}`);

    remove.mockRejectedValueOnce(new HaRestError(500, "boom"));
    await expect(repository.closeOptions(FLOW_ID)).rejects.toThrow("boom");
  });

  it("deletes an entry by its ID and reads only the entries of the integration 'group'", async () => {
    const { repository, remove, call } = setup();
    call.mockResolvedValueOnce([
      { entry_id: ENTRY_ID, domain: "group", title: "Wohnzimmer" },
      { entry_id: "01JDXQ2V3W4X5Y6Z7A8B9C0D1F", domain: "template", title: "Fremd" },
    ]);

    await repository.deleteEntry(ENTRY_ID);
    const entries = await repository.groupEntries();

    expect(remove).toHaveBeenCalledWith(`config/config_entries/entry/${ENTRY_ID}`);
    expect(call).toHaveBeenCalledWith({ type: "config_entries/get", payload: { domain: "group" } });
    expect(entries).toEqual([{ entryId: ENTRY_ID, title: "Wohnzimmer" }]);
  });

  it("sets who hid an entity in the registry", async () => {
    const { repository, call } = setup();

    await repository.setHiddenBy({ entityId: "light.eins", hiddenBy: "user" });

    expect(call).toHaveBeenCalledWith({
      type: "config/entity_registry/update",
      payload: { entity_id: "light.eins", hidden_by: "user" },
    });
  });
});
