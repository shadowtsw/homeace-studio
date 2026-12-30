import { isSecretAttribute } from "./secret-attributes";

describe("isSecretAttribute", () => {
  it.each([
    ["access_token", "abc"],
    ["Access_Token", "abc"],
    ["accessToken", "abc"],
    ["token", null],
    ["entity_picture", null],
    ["entity_picture_local", "/api/media_player_proxy/media_player.x?token=abc&cache=1"],
    ["picture_url", "https://example.org/a.jpg"],
    ["api_key", "abc"],
    ["apikey", "abc"],
    ["API key", "abc"],
    ["client_secret", "abc"],
    ["password", 1234],
    ["wifi_passwd", "abc"],
    ["credentials", "abc"],
  ])("holds back %s by its name", (name, value) => {
    expect(isSecretAttribute(name, value)).toBe(true);
  });

  it.each([
    "/api/camera_proxy/camera.x?token=abc",
    "https://example.org/feed?format=ics&api_key=abc",
    "/api/image/serve/1?authSig=abc",
    "https://example.org/a?X-Amz-Signature=abc",
    "rtsp://admin:pa#ss@192.0.2.4/stream",
    "http://admin:1234@192.0.2.4",
  ])("holds back an address that opens something: %s", (value) => {
    expect(isSecretAttribute("stream_source", value)).toBe(true);
  });

  it.each([
    ["total_tokens", 1200],
    ["tokenizer", "small"],
    ["token_expires", "2026-12-31T00:00:00+00:00"],
    ["token_expires_in", 3600],
    ["password_required", true],
    ["has_token", true],
    ["picture_mode", "cinema"],
    ["picture_count", 12],
    ["secretary", "Alex"],
    ["key_pressed", "up"],
    ["monkey", "on"],
    ["release_url", "https://example.org/releases?page=2&keyword=a"],
    ["source_url", "http://192.0.2.4:8123/radio@home"],
    ["contact", "mail@example.org"],
    ["code_format", "number"],
  ])("lets the harmless %s through", (name, value) => {
    expect(isSecretAttribute(name, value)).toBe(false);
  });

  it("is quick with a long text", () => {
    const long = `//${"a".repeat(50_000)}?${"a-".repeat(50_000)}`;

    expect(isSecretAttribute("note", long)).toBe(false);
  });
});
