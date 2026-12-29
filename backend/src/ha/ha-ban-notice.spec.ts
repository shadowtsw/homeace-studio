import { HaBanNotice, isBanAnswer } from "./ha-ban-notice";

const BAN = { status: 403, text: "403: Forbidden" };

describe("isBanAnswer", () => {
  it("knows HA's bare 403 only", () => {
    expect(isBanAnswer(BAN)).toBe(true);
    expect(isBanAnswer({ status: 403, text: '{"error":"access_denied"}' })).toBe(false);
    expect(isBanAnswer({ status: 403, text: "<html>403 Forbidden</html>" })).toBe(false);
    expect(isBanAnswer({ status: 401, text: "401: Unauthorized" })).toBe(false);
  });
});

describe("HaBanNotice", () => {
  const setUp = (haUrl: string | null = "http://ha:8123") => {
    const warn = jest.fn();
    return { warn, notice: new HaBanNotice(haUrl, { warn }, () => 0) };
  };

  afterEach(() => jest.restoreAllMocks());

  it("names the way out once, however often HA answers so", () => {
    const { warn, notice } = setUp();

    expect(notice.isBanned(BAN)).toBe(true);
    expect(notice.isBanned(BAN)).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ip_bans.yaml"));
  });

  it("asks an open page, without any token, when a WebSocket was refused", async () => {
    const { warn, notice } = setUp();
    const fetchMock = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(BAN.text, { status: BAN.status }));

    await notice.look();

    expect(fetchMock.mock.calls[0][0]).toBe("http://ha:8123/manifest.json");
    expect(fetchMock.mock.calls[0][1]?.headers).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("says nothing while HA is away", async () => {
    const { warn, notice } = setUp();
    jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNREFUSED"));

    await notice.look();

    expect(warn).not.toHaveBeenCalled();
  });

  it("stays out of the app inside HA", async () => {
    const { warn, notice } = setUp(null);
    const fetchMock = jest.spyOn(globalThis, "fetch");

    expect(notice.isBanned(BAN)).toBe(false);
    await notice.look();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
