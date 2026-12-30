// Copied from core/attributes/__tests__/secretAttributes.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it, vi } from "vitest";

import { isSecretAttribute } from "../secretAttributes";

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
    ["passcode", "abc"],
    ["door_pass_code", 1234],
    ["wifi_pwd", "abc"],
    ["wifiPsk", "abc"],
    ["otp", 123456],
    ["totp_seed", "abc"],
    ["pin", 1234],
    ["user_pin_code", "1234"],
    ["pincode", "1234"],
    ["PIN", "1234"],
    ["webhook_id", "abc"],
    ["webhookUrl", "https://example.org/api/webhook/abc"],
    ["session_id", "abc"],
    ["sessionId", "abc"],
    ["cookie", "abc"],
    ["bearer", "abc"],
    ["jwt", "abc"],
    ["token_refresh", "abc"],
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
    "first http://192.0.2.4:8123/ then rtsp://admin:abc@192.0.2.5",
    "//a:b//c:d@e",
    "https://example.org/callback?auth=abc",
    "https://example.org/callback?state=1&code=abc",
    "/api/stream?session=abc",
    "example.org/feed?token=abc",
    "example.org?token=abc",
    "?token=abc",
    "/media/local/My Song?authSig=abc",
    "data:image/png;base64,iVBORw0KGgo=",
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
    ["last_token_refresh", "2026-12-30T08:00:00+00:00"],
    ["token_valid_until", "2026-12-31"],
    ["password_strength", "strong"],
    ["password_last_changed", "2026-12-01"],
    ["secret_santa", "Alex"],
    ["pincode_length", 4],
    ["pin_required", "yes"],
    ["spinning", "on"],
    ["pinned", "yes"],
    ["shopping", "open"],
    ["session", "evening"],
    ["media_title", "Song?token=love"],
    ["media_title", "Which one?code=red"],
    ["area_url", "https://example.org/map?zipcode=12345&country_code=de"],
    ["note", "Meet at 10:30, mail@example.org"],
  ])("lets the harmless %s through", (name, value) => {
    expect(isSecretAttribute(name, value)).toBe(false);
  });

  it.each([
    ["an address over and over", "note", "//a:".repeat(64_000)],
    ["one long word", "note", `//${"a".repeat(50_000)}?${"a-".repeat(50_000)}`],
    ["a long name", "a_".repeat(64_000), "abc"],
  ])("never searches all of a very long text: %s", (_what, name, value) => {
    const search = vi.spyOn(RegExp.prototype, "test");
    isSecretAttribute(name, value);
    const lengths = search.mock.calls.map(([text]) => text.length);
    search.mockRestore();

    expect(Math.max(0, ...lengths)).toBeLessThanOrEqual(2100);
  });

  it("holds back a login whose end lies behind the part it looks at", () => {
    // What is shown of it (255 characters) would be the start of the password
    for (const length of [1950, 1980, 1985, 1986, 1987, 1988, 1990, 2000, 5000]) {
      const address = `rtsp://admin:${"p".repeat(length)}@192.0.2.4`;
      expect(isSecretAttribute("stream", address)).toBe(true);
    }
  });

  it("holds back a key anywhere in the part that is shown", () => {
    for (let at = 1; at <= 255; at += 1) {
      const text = `/${"x".repeat(at)}?token=abc${"y".repeat(5000)}`;
      expect(isSecretAttribute("stream", text)).toBe(true);
    }
  });

  it("lets a long harmless text through", () => {
    expect(isSecretAttribute("note", "http://192.0.2.4:8123/a is fine. ".repeat(500))).toBe(false);
  });
});
