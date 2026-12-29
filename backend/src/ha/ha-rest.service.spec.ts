import { HaRestError, HaRestService } from "./ha-rest.service";
import { HaTimeoutError } from "./ha-timeout.error";
import { HaTokenGate, HaTokenRejectedError } from "./ha-token-gate";
import { HaUnreachableError } from "./ha-unreachable.error";

const ENDPOINT = {
  restUrl: "http://ha.local:8123/api",
  websocketUrl: "ws://ha.local:8123/api/websocket",
  token: "secret",
  isAddon: false,
};

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("HaRestService", () => {
  const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
  const service = new HaRestService(ENDPOINT);

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  it("sends the token and returns the JSON answer", async () => {
    fetchMock.mockResolvedValue(answer(200, { id: "1" }));

    await expect(service.get("config/automation/config/1")).resolves.toEqual({ id: "1" });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("http://ha.local:8123/api/config/automation/config/1");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer secret" });
  });

  it("returns null for resources HA does not know", async () => {
    fetchMock.mockResolvedValue(answer(404, { message: "Resource not found" }));

    await expect(service.get("config/automation/config/x")).resolves.toBeNull();
  });

  it("never writes a number it could only write rounded", async () => {
    const body: unknown = JSON.parse('{"actions":[{"data":{"id":123456789012345678}}]}');

    await expect(service.post({ path: "config/automation/config/1", body })).rejects.toMatchObject({
      response: { message: "NUMBER_NOT_EXACT" },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never sends a text with half a character pair, HA would refuse the whole body", async () => {
    const body = { name: "Küche", options: ["ok 😀", "half \udc00"] };

    await expect(
      service.post({ path: "config/config_entries/flow/x", body }),
    ).rejects.toMatchObject({
      response: {
        message: "VALIDATION_FAILED",
        fields: [{ field: "options.1", message: "INVALID_VALUE" }],
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts JSON and throws HA's message on errors", async () => {
    fetchMock.mockResolvedValue(answer(400, { message: "Message malformed: bad" }));

    const result = service.post({ path: "config/automation/config/1", body: { alias: "A" } });

    await expect(result).rejects.toEqual(new HaRestError(400, "Message malformed: bad"));
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: "POST",
      body: JSON.stringify({ alias: "A" }),
    });
  });

  it("hands on which fields HA refused, where a dialog says so", async () => {
    fetchMock.mockResolvedValue(answer(400, { errors: { entities: "invalid_entity" } }));

    const result = service.post({ path: "config/config_entries/flow/abc", body: {} });

    await expect(result).rejects.toMatchObject({
      status: 400,
      errors: { entities: "invalid_entity" },
    });
  });

  it("says HA did not answer in time when the time limit ends the request", async () => {
    fetchMock.mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));

    const result = service.post({ path: "config/config_entries/flow/abc", body: {} });

    await expect(result).rejects.toBeInstanceOf(HaTimeoutError);
  });

  // Fund 85 c: HA restarting in the middle of a save was "500 INTERNAL_ERROR"
  it("says HA is unreachable when the request is refused or dropped, with the cause", async () => {
    const refused = new TypeError("fetch failed");
    fetchMock.mockRejectedValue(refused);

    const result = service.get("config/x");

    await expect(result).rejects.toBeInstanceOf(HaUnreachableError);
    await expect(result).rejects.toMatchObject({ cause: refused });
  });

  it("says HA is unreachable when the Supervisor's proxy answers that HA is not up", async () => {
    fetchMock.mockResolvedValueOnce(new Response("502: Bad Gateway", { status: 502 }));
    fetchMock.mockResolvedValueOnce(answer(503, { message: "starting" }));

    await expect(
      service.post({ path: "config/automation/config/1", body: {} }),
    ).rejects.toBeInstanceOf(HaUnreachableError);
    await expect(service.get("config/x")).rejects.toBeInstanceOf(HaUnreachableError);
  });

  it("keeps HA's other error answers as they are", async () => {
    fetchMock.mockResolvedValue(answer(500, { message: "Boom" }));

    await expect(service.get("config/x")).rejects.toBeInstanceOf(HaRestError);
  });

  it("after a 401 asks HA nothing more (outside HA), so HA does not ban HomeAce", async () => {
    const guarded = new HaRestService(
      ENDPOINT,
      new HaTokenGate(true, { error: jest.fn() } as never),
    );
    fetchMock.mockImplementation(() => Promise.resolve(answer(401, { message: "Unauthorized" })));

    await expect(guarded.get("config/x")).rejects.toBeInstanceOf(HaRestError);
    await expect(guarded.get("config/y")).rejects.toBeInstanceOf(HaTokenRejectedError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks one by one until HA took the token: many reads at once count as one refusal", async () => {
    const guarded = new HaRestService(
      ENDPOINT,
      new HaTokenGate(true, { error: jest.fn() } as never),
    );
    fetchMock.mockImplementation(() => Promise.resolve(answer(401, { message: "Unauthorized" })));

    const reads = await Promise.allSettled(["a", "b", "c", "d"].map((path) => guarded.get(path)));

    expect(reads.every(({ status }) => status === "rejected")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks at the same time once HA took the token", async () => {
    const guarded = new HaRestService(ENDPOINT, new HaTokenGate(true));
    fetchMock.mockImplementation(() => Promise.resolve(answer(200, {})));
    await guarded.get("first");

    fetchMock.mockImplementation(() => new Promise(() => undefined));
    void guarded.get("a");
    void guarded.get("b");
    await new Promise((resolve) => setImmediate(resolve));

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("without an active gate (the app inside HA) keeps asking after a 401, as before", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(answer(401, { message: "Unauthorized" })));

    await expect(service.get("config/x")).rejects.toBeInstanceOf(HaRestError);
    await expect(service.get("config/y")).rejects.toBeInstanceOf(HaRestError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
