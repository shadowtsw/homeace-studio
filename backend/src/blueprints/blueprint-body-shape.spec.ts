import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

import express, { json, type NextFunction, type Request, type Response } from "express";

import { refuseBodyOverShape } from "./blueprint-body-shape";
import { BLUEPRINT_BODY_LIMIT, BLUEPRINT_BODY_SHAPE } from "./blueprints.constants";

/** Steps of the large blueprint: about 700 KB of YAML and 41 000 values as a recipe. */
const LARGE_STEPS = 5_000;

/** A blueprint as big as the largest real ones: many inputs, many steps, long texts. */
function largeBlueprint(): string {
  const inputs = Array.from(
    { length: 195 },
    (_, index) =>
      `    input_${index}:\n      name: Input ${index}\n      description: ${"Text ".repeat(40)}\n` +
      `      default: ${index}\n      selector:\n        number:\n          min: 0\n          max: 100\n`,
  ).join("");
  const steps = Array.from(
    { length: LARGE_STEPS },
    (_, index) =>
      `  - action: light.turn_on\n    target:\n      entity_id: !input input_${index % 195}\n` +
      `    data:\n      brightness_pct: ${index % 100}\n      transition: 2\n`,
  ).join("");
  return (
    `blueprint:\n  name: Large\n  domain: automation\n  input:\n${inputs}` +
    `triggers:\n  - trigger: state\n    entity_id: !input input_0\nactions:\n${steps}`
  );
}

/** The same blueprint as the recipe tree the frontend sends for an own blueprint. */
function largeRecipe(): Record<string, unknown> {
  const input = Object.fromEntries(
    Array.from({ length: 195 }, (_, index) => [
      `input_${index}`,
      { name: `Input ${index}`, default: index, selector: { number: { min: 0, max: 100 } } },
    ]),
  );
  const actions = Array.from({ length: LARGE_STEPS }, (_, index) => ({
    action: "light.turn_on",
    target: { entity_id: { "!input": `input_${index % 195}` } },
    data: { brightness_pct: index % 100, transition: 2 },
  }));
  return { blueprint: { name: "Large", domain: "automation", input }, actions };
}

describe("the shape limit of the blueprint routes", () => {
  let server: Server;
  let url: string;
  let handled: number;

  beforeAll(async () => {
    const app = express();
    app.use(json({ limit: BLUEPRINT_BODY_LIMIT, verify: refuseBodyOverShape }));
    app.post("/", (_request, response) => {
      handled += 1;
      response.status(200).json({ ok: true });
    });
    // What the API's exception filter reads: the parser's status and `expose`
    app.use(
      (
        error: { status?: number; expose?: boolean },
        _request: Request,
        response: Response,
        // Express knows an error handler by its four parameters
        next: NextFunction,
      ) => {
        if (response.headersSent) {
          next(error);
          return;
        }
        response.status(500).json({ status: error.status, expose: error.expose });
      },
    );
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });

  afterAll(() => new Promise((resolve) => server.close(resolve)));

  beforeEach(() => {
    handled = 0;
  });

  async function post(body: unknown): Promise<{ status: number; answer: unknown }> {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, answer: await response.json() };
  }

  it("refuses many keys at once as too large, before anything reads the body (lab 12a, R1)", async () => {
    const keys = Object.fromEntries(
      Array.from({ length: 100_000 }, (_, index) => [`k${index}`, 0]),
    );

    // No clock here (a loaded build machine makes any time limit flaky): the proof is that the body
    // was never parsed, so nothing later could walk it. The time is measured in the lab.
    const parse = jest.spyOn(JSON, "parse");
    const { answer } = await post({ text: "a", ...keys });
    const bodyParses = parse.mock.calls.filter(([text]) => text.length > 1_000_000);
    parse.mockRestore();

    expect(answer).toEqual({ status: 413, expose: true });
    expect(handled).toBe(0);
    expect(bodyParses).toEqual([]);
  });

  it("refuses the same keys hidden in a field nobody asked for", async () => {
    const wide = Object.fromEntries(
      Array.from({ length: BLUEPRINT_BODY_SHAPE.maxKeysPerObject + 1 }, (_, index) => [
        `k${index}`,
        0,
      ]),
    );

    expect((await post({ text: "a", extra: wide })).answer).toEqual({ status: 413, expose: true });
  });

  it("refuses too many values and too deep nesting", async () => {
    const many = Array.from({ length: BLUEPRINT_BODY_SHAPE.maxValues + 1 }, () => 0);
    let deep: unknown = 0;
    for (let level = 0; level < BLUEPRINT_BODY_SHAPE.maxDepth; level += 1) deep = [deep];

    expect((await post({ recipe: { many } })).answer).toEqual({ status: 413, expose: true });
    expect((await post({ recipe: deep })).answer).toEqual({ status: 413, expose: true });
  });

  it("lets a large real-sized blueprint through as a text to import", async () => {
    const text = largeBlueprint();
    // About as long as the longest real one (701 KB), below the 1 MB a text may have
    expect(text.length).toBeGreaterThan(650_000);
    expect(text.length).toBeLessThan(1_048_576);

    expect(await post({ text, path: "imported/large.yaml" })).toEqual({
      status: 200,
      answer: { ok: true },
    });
  });

  it("lets the same blueprint through as a recipe of an own blueprint", async () => {
    expect(await post({ recipe: largeRecipe(), path: "homeace/large.yaml" })).toEqual({
      status: 200,
      answer: { ok: true },
    });
  });
});
