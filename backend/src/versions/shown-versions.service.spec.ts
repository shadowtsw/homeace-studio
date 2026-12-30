import { HIDDEN_STATE_FIELD } from "../core/helpers/hiddenText";
import { hidesRecordOf } from "../hidden-texts/hidden-text";
import type { HiddenTextsService } from "../hidden-texts/hidden-texts.service";
import { ShownVersionsService } from "./shown-versions.service";
import type { VersionsView } from "./versions.model";

const service = new ShownVersionsService({
  hidesIn: () => Promise.resolve(hidesRecordOf([])),
} as unknown as HiddenTextsService);

const viewOf = (kind: string, config: Record<string, unknown>): VersionsView =>
  ({ ref: { kind, key: "1" }, versions: [{ id: "v1", config }] }) as unknown as VersionsView;

describe("ShownVersionsService", () => {
  it("seals the value of a password helper in a scene's version, also a plain one", async () => {
    const config = {
      name: "Evening",
      entities: { "input_text.pin": "1234", "light.desk": "on", "switch.fan": { state: "on" } },
    };
    const shown = await service.of(viewOf("scene", config));

    expect(JSON.stringify(shown)).not.toContain("1234");
    expect(shown.versions[0]?.config).toEqual({
      name: "Evening",
      entities: {
        "input_text.pin": { [HIDDEN_STATE_FIELD]: expect.any(String) as string },
        "light.desk": "on",
        "switch.fan": { state: "on" },
      },
    });
    // What HomeAce keeps is untouched: bringing it back needs the value
    expect(config.entities["input_text.pin"]).toBe("1234");
  });

  it("leaves the versions of an automation as they are: what is typed in there is shown", async () => {
    const view = viewOf("automation", { conditions: [{ state: "1234" }] });
    expect(await service.of(view)).toBe(view);
  });
});
