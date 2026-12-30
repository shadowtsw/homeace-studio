import { readFileSync } from "node:fs";
import { join } from "node:path";
import { STAND_STILL_REASON } from "./stand-still";

import { ConflictException, UnprocessableEntityException } from "@nestjs/common";

import { GATE_PROBLEM } from "../core/blueprints/import/blueprintFormat";
import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { HaAnswerTooLargeError } from "../ha/ha-answer-too-large.error";
import { HA_FLOW_ANSWER_MAX_BYTES, HA_REST_PATH } from "../ha/ha.constants";
import { BlueprintsService } from "./blueprints.service";
import { runCheck } from "./check/blueprint-check";
import { BlueprintCheckerService } from "./check/blueprint-checker.service";
import { HaBlueprintRepository } from "./repositories/ha-blueprint.repository";

const MOTION_LIGHT = readFileSync(
  join(__dirname, "check", "__fixtures__", "motion-light.yaml"),
  "utf8",
);

const COVER_VISIBLE = readFileSync(
  join(__dirname, "check", "__fixtures__", "cover-visible.yaml"),
  "utf8",
);

function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const rest = new DemoHaRestService(fake);
  // The check in-process (the worker has its own test, run-in-worker.spec.ts). The JSON copy stands
  // for the worker's copy: the demo's structuredClone makes objects of Jest's outer realm.
  const checker = new BlueprintCheckerService(({ request }) =>
    Promise.resolve(runCheck(JSON.parse(JSON.stringify(request)) as typeof request)),
  );
  const repository = new HaBlueprintRepository(ha);
  return { rest, repository, service: new BlueprintsService(repository, checker) };
}

describe("BlueprintsService", () => {
  it("lists automation and script blueprints, own ones marked", async () => {
    const { service } = setup();

    const list = await service.list();

    expect(list.map((item) => [item.domain, item.path, item.isOwn])).toEqual([
      ["script", "demo/ask_and_act.yaml", false],
      ["automation", "demo/dimmer_remote.yaml", false],
      ["automation", "homeace/door_left_open.yaml", true],
      ["automation", "homeace/evening_light.yaml", true],
      ["automation", "demo/field_zoo.yaml", false],
      ["automation", "demo/light_on_motion.yaml", false],
      ["automation", "homeace/movie_night.yaml", true],
      ["automation", "demo/room_climate.yaml", false],
    ]);
    expect(list[5]).toMatchObject({
      name: "Light on motion",
      sourceUrl: "https://example.com/blueprints/light_on_motion.yaml",
      inputCount: 5,
      error: null,
      users: [],
    });
  });

  it("reads the two demo blueprints for the tutorial and the export try-out", async () => {
    const { service } = setup();

    const remote = await service.read({ domain: "automation", path: "demo/dimmer_remote.yaml" });
    const movie = await service.read({ domain: "automation", path: "homeace/movie_night.yaml" });

    if (!remote.checked.isOk || !movie.checked.isOk) throw new Error("not readable");
    expect(remote.checked.recipe.ingredients.map((item) => item.name)).toEqual([
      "Remote",
      "Light",
      "Step size",
    ]);
    expect(movie.checked.recipe.ingredients.map((item) => item.name)).toEqual(["Start"]);
    expect(JSON.stringify(movie.checked.recipe.flow)).toContain("light.living_room_floor_lamp");
  });

  it("reads an installed blueprint as a recipe through markers", async () => {
    const { service } = setup();

    const view = await service.read({ domain: "automation", path: "demo/light_on_motion.yaml" });

    if (!view.checked.isOk) throw new Error(JSON.stringify(view.checked.problems));
    const { recipe } = view.checked;
    expect(recipe.ingredients.map((item) => [item.key, item.role])).toEqual([
      ["motion", "required"],
      ["light", "required"],
      ["wait", "optional"],
      ["light_data", "optional"],
      ["also_do", "optional"],
    ]);
    expect(recipe.ingredients.map((item) => item.field).slice(-2)).toEqual(["yaml", "slot"]);
    expect(JSON.stringify(recipe.flow)).not.toContain("homeace-input-");
    expect(recipe.flow.actions).toContainEqual({ delay: { "!input": "wait" } });
    expect(recipe.flow.actions).toContainEqual({ sequence: { "!input": "also_do" } });
  });

  it("refuses a blueprint as too large when HA fills it in beyond what the app reads", async () => {
    const { service } = setup();
    const substitute = jest.spyOn(HaBlueprintRepository.prototype, "substitute").mockRejectedValue(
      new HaAnswerTooLargeError({
        what: "blueprint/substitute",
        maxBytes: HA_FLOW_ANSWER_MAX_BYTES,
      }),
    );

    const view = await service.read({ domain: "automation", path: "demo/light_on_motion.yaml" });

    expect(view.checked).toEqual({
      isOk: false,
      problems: [{ code: GATE_PROBLEM.limit, path: "" }],
    });
    substitute.mockRestore();
  });

  it("reads an installed blueprint with visible inputs with all their places (HA 2026.11)", async () => {
    const { service } = setup();
    const path = "imported/cover_visible.yaml";
    const preview = await service.preview(COVER_VISIBLE);
    if (!preview.isOk) throw new Error(JSON.stringify(preview.problems));
    await service.importText({ text: COVER_VISIBLE, path, allowOverride: false });

    const view = await service.read({ domain: "automation", path });

    if (!view.checked.isOk) throw new Error(JSON.stringify(view.checked.problems));
    const { recipe } = view.checked;
    // The same recipe as from the text: every hidden input that can show has its place again. Gaps:
    // `never` (visible: false), `winter_only` (never holds), `mode` (decides about itself)
    const placesOf = (flow: unknown) =>
      [...JSON.stringify(flow).matchAll(/"!input":"([^"]+)"/g)].map((match) => match[1]).sort();
    expect(placesOf(recipe.flow)).toEqual(
      placesOf(preview.recipe.flow).filter(
        (key) => !["never", "winter_only", "mode"].includes(key),
      ),
    );
    expect(recipe.ingredients).toEqual(preview.recipe.ingredients);
    expect(recipe.sections).toEqual(preview.recipe.sections);
    expect(JSON.stringify(recipe.flow)).not.toContain("homeace-input-");
  });

  it("previews a text from outside with a free path, saving nothing", async () => {
    const { service } = setup();

    const preview = await service.preview(MOTION_LIGHT);

    expect(preview).toMatchObject({
      isOk: true,
      suggestedPath: "imported/motion_light_now.yaml",
      exists: false,
    });
    expect((await service.list()).length).toBe(8);
  });

  it("adds a row for a missing file that flows still name, with those flows", async () => {
    const { service } = setup();
    const still = {
      domain: "automation" as const,
      path: "community/appliance_done.yaml",
      blueprintName: "appliance_done",
      reason: STAND_STILL_REASON.missing,
    };

    const list = await service.list([
      { ...still, entityId: "automation.dryer_done" },
      { ...still, entityId: "automation.washer_done" },
      {
        ...still,
        path: "demo/light_on_motion.yaml",
        entityId: "automation.x",
        reason: "needsInput",
      },
    ]);

    expect(list.filter((row) => row.isMissing)).toEqual([
      expect.objectContaining({
        path: "community/appliance_done.yaml",
        name: "appliance_done",
        error: null,
        users: ["automation.dryer_done", "automation.washer_done"],
      }),
    ]);
  });

  // Fund 85 b: HA leaves a disabled automation out of the users; "Benutzt von" names it all the same
  it("names a flow disabled in HA among the users of its file", async () => {
    const { service } = setup();
    const path = "demo/light_on_motion.yaml";

    const list = await service.list([
      { entityId: "automation.off", domain: "automation", path, reason: "disabled" },
      {
        entityId: "automation.gone",
        domain: "automation",
        path: "x/gone.yaml",
        reason: "disabled",
      },
    ]);

    expect(list.find((row) => row.path === path)?.users).toContain("automation.off");
    expect(list.some((row) => row.path === "x/gone.yaml")).toBe(false);
  });

  it("names the blueprint that is there already, and a free path next to it", async () => {
    const { service } = setup();
    const path = "imported/motion_light_now.yaml";
    await service.importText({ text: MOTION_LIGHT, path, allowOverride: false });

    const preview = await service.preview(MOTION_LIGHT);

    expect(preview).toMatchObject({ isOk: true, exists: true, existingPath: path });
    expect(preview.suggestedPath).not.toBe(path);
  });

  it("answers a refused text with the gate's problems", async () => {
    const { service } = setup();

    const preview = await service.preview(
      "blueprint:\n  name: x\n  domain: automation\nx: !secret a\n",
    );

    expect(preview).toMatchObject({
      isOk: false,
      problems: [{ code: GATE_PROBLEM.forbiddenTag, params: { line: 4 } }],
    });
  });

  it("imports only what it wrote itself and never overwrites unasked", async () => {
    const { service } = setup();
    const path = "imported/motion_light_now.yaml";

    const saved = await service.importText({ text: MOTION_LIGHT, path, allowOverride: false });
    expect(saved).toMatchObject({ path, name: "Motion light now", isOwn: false });

    await expect(
      service.importText({ text: MOTION_LIGHT, path, allowOverride: false }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.importText({ text: MOTION_LIGHT, path, allowOverride: true }),
    ).resolves.toMatchObject({ path });
  });

  it("cuts the source link itself: no token from the request or the text reaches HA", async () => {
    const { repository, service } = setup();
    const save = jest.spyOn(repository, "save");
    const withToken = "https://example.com/a/light.yaml?token=ghp_secret#top";
    const text = MOTION_LIGHT.replace(
      "  domain: automation\n",
      `  domain: automation\n  source_url: ${withToken}\n`,
    );

    // An older client sends the link with its query; a pasted text or a file brings its own
    await service.importText({
      text,
      path: "imported/a.yaml",
      allowOverride: false,
      sourceUrl: withToken,
    });
    await service.importText({ text, path: "imported/b.yaml", allowOverride: false });

    const [fromLink, fromText] = save.mock.calls.map(([options]) => options);
    expect(fromLink.sourceUrl).toBe("https://example.com/a/light.yaml");
    expect(fromText.sourceUrl).toBeNull();
    for (const { yaml } of [fromLink, fromText]) {
      expect(yaml).toContain('source_url: "https://example.com/a/light.yaml"\n');
      expect(yaml).not.toContain("ghp_secret");
    }
    expect(save.mock.calls).toHaveLength(2);
  });

  it("puts an author named homeassistant or homeace into imported/ and says why (point 6)", async () => {
    const { service } = setup();
    const by = (author: string) =>
      MOTION_LIGHT.replace("  domain: automation\n", `  domain: automation\n  author: ${author}\n`);

    const ha = await service.preview(by("HomeAssistant"));
    const own = await service.preview(by("homeace"));
    const other = await service.preview(by("frenck"));

    expect(ha).toMatchObject({
      suggestedPath: "imported/motion_light_now.yaml",
      reservedFolder: "homeassistant",
    });
    expect(own).toMatchObject({
      suggestedPath: "imported/motion_light_now.yaml",
      reservedFolder: "homeace",
    });
    expect(other).toMatchObject({ suggestedPath: "frenck/motion_light_now.yaml" });
    expect(other).not.toHaveProperty("reservedFolder");
  });

  it("refuses to import into the own folder, Home Assistant's folder or a refused text", async () => {
    const { service } = setup();

    await expect(
      service.importText({ text: MOTION_LIGHT, path: "homeace/x.yaml", allowOverride: false }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_PATH_INVALID" } });
    await expect(
      service.importText({
        text: MOTION_LIGHT,
        path: "homeassistant/motion_light.yaml",
        allowOverride: true,
      }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_PATH_INVALID" } });
    await expect(
      service.importText({ text: "a: 1\n", path: "imported/x.yaml", allowOverride: false }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it("does not delete a blueprint in use, then does", async () => {
    const { rest, service } = setup();
    const ref = { domain: "automation" as const, path: "demo/light_on_motion.yaml" };
    await rest.post({
      path: HA_REST_PATH.automationConfig + "bp1",
      body: {
        id: "bp1",
        alias: "Hall light",
        use_blueprint: {
          path: ref.path,
          input: { motion: "binary_sensor.terrace_motion", light: { entity_id: "light.terrace" } },
        },
      },
    });

    expect(await service.users(ref)).toEqual(["automation.hall_light"]);
    await expect(service.delete(ref)).rejects.toBeInstanceOf(ConflictException);

    await rest.delete(HA_REST_PATH.automationConfig + "bp1");
    await service.delete(ref);
    expect((await service.list()).map((item) => item.path)).not.toContain(ref.path);
  });
});
