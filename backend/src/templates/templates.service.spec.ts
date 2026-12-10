import type { HaUser } from "../preferences/ha-user";
import type { RenderAnswer, TemplatesRepository } from "./templates.repository";
import { TemplatesService } from "./templates.service";

type Pending = { template: string; finish: (answer: RenderAnswer) => void; fail: () => void };

/** A repository whose renders end only when the test says so. */
function slowRepository(): { repository: TemplatesRepository; pending: Pending[] } {
  const pending: Pending[] = [];
  const repository: TemplatesRepository = {
    render: (template) =>
      new Promise((resolve, reject) => {
        pending.push({ template, finish: resolve, fail: () => reject(new Error("gone")) });
      }),
  };
  return { repository, pending };
}

const answer = (result: unknown): RenderAnswer => ({
  result,
  isCut: false,
  entities: [],
  watchesAll: false,
});
const ANNA: HaUser = { id: "anna", name: "Anna" };
const BEN: HaUser = { id: "ben", name: "Ben" };
const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe("TemplatesService", () => {
  it("renders right away when nothing of the person runs", async () => {
    const { repository, pending } = slowRepository();
    const service = new TemplatesService(repository);

    const reply = service.render({ user: ANNA, template: "{{ 1 }}" });
    expect(pending.map((item) => item.template)).toEqual(["{{ 1 }}"]);
    pending[0]?.finish(answer(1));

    await expect(reply).resolves.toEqual(answer(1));
  });

  it("lets only the newest waiting request of a person reach HA", async () => {
    const { repository, pending } = slowRepository();
    const service = new TemplatesService(repository);

    const first = service.render({ user: ANNA, template: "a" });
    const second = service.render({ user: ANNA, template: "ab" });
    const third = service.render({ user: ANNA, template: "abc" });

    await expect(second).resolves.toEqual({ superseded: true });
    expect(pending).toHaveLength(1);

    pending[0]?.finish(answer("a"));
    await expect(first).resolves.toEqual(answer("a"));
    await flush();
    expect(pending.map((item) => item.template)).toEqual(["a", "abc"]);

    pending[1]?.finish(answer("abc"));
    await expect(third).resolves.toEqual(answer("abc"));
  });

  it("never makes one person wait for another", () => {
    const { repository, pending } = slowRepository();
    const service = new TemplatesService(repository);

    void service.render({ user: ANNA, template: "anna" });
    void service.render({ user: BEN, template: "ben" });

    expect(pending.map((item) => item.template)).toEqual(["anna", "ben"]);
  });

  it("hands a failure to the waiting request too, and starts fresh afterwards", async () => {
    const { repository, pending } = slowRepository();
    const service = new TemplatesService(repository);

    const first = service.render({ user: null, template: "a" });
    const second = service.render({ user: null, template: "b" });
    pending[0]?.fail();
    await expect(first).rejects.toThrow("gone");
    await flush();
    pending[1]?.fail();
    await expect(second).rejects.toThrow("gone");

    const third = service.render({ user: null, template: "c" });
    expect(pending).toHaveLength(3);
    pending[2]?.finish(answer("c"));
    await expect(third).resolves.toEqual(answer("c"));
  });
});
