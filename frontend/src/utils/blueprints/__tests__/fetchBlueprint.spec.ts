import { describe, expect, it, vi } from "vitest";

import { MAX_BLUEPRINT_BYTES } from "@/core/blueprints/blueprintFormat";

import {
  FETCH_PROBLEM,
  fetchBlueprintText,
  isForumLink,
  linkIn,
  rawUrlOf,
  readBlueprintFile,
} from "../fetchBlueprint";

const TEXT = "blueprint:\n  name: Licht\n  domain: automation\n";

function answer(body: BodyInit | null, init: ResponseInit = {}): typeof fetch {
  return vi.fn<typeof fetch>(async () => new Response(body, init));
}

describe("linkIn", () => {
  it("takes a single line that starts like a link", () => {
    expect(linkIn("  https://github.com/a/b/blob/main/x.yaml \n")).toBe(
      "https://github.com/a/b/blob/main/x.yaml",
    );
    expect(linkIn("ftp://example.com/x.yaml")).toBe("ftp://example.com/x.yaml");
  });

  it("treats anything else as the blueprint text itself", () => {
    expect(linkIn(TEXT)).toBeNull();
    expect(linkIn("https://a.example/x\nblueprint:")).toBeNull();
  });
});

describe("rawUrlOf", () => {
  it("turns a GitHub page into its raw file", () => {
    expect(rawUrlOf("https://github.com/me/repo/blob/main/bp/light.yaml")?.href).toBe(
      "https://raw.githubusercontent.com/me/repo/main/bp/light.yaml",
    );
  });

  it("turns a gist into its raw text", () => {
    expect(rawUrlOf("https://gist.github.com/me/abc123")?.href).toBe(
      "https://gist.githubusercontent.com/me/abc123/raw",
    );
  });

  it("drops user and password from a link", () => {
    expect(rawUrlOf("https://user:secret@example.com/x.yaml")?.href).toBe(
      "https://example.com/x.yaml",
    );
  });

  it("refuses everything but http(s)", () => {
    expect(rawUrlOf("file:///etc/passwd")).toBeNull();
    expect(rawUrlOf("javascript:alert(1)")).toBeNull();
    expect(rawUrlOf("data:text/plain,blueprint")).toBeNull();
    expect(rawUrlOf("not a link")).toBeNull();
  });
});

describe("fetchBlueprintText", () => {
  it("fetches the text without cookies or referrer", async () => {
    const fetchFn = answer(TEXT);

    const got = await fetchBlueprintText({
      link: "https://github.com/me/repo/blob/main/light.yaml",
      fetchFn,
    });

    expect(got).toEqual({
      isOk: true,
      text: TEXT,
      sourceUrl: "https://github.com/me/repo/blob/main/light.yaml",
    });
    expect(fetchFn).toHaveBeenCalledWith(
      "https://raw.githubusercontent.com/me/repo/main/light.yaml",
      expect.objectContaining({ credentials: "omit", referrerPolicy: "no-referrer" }),
    );
  });

  it("keeps the link without user, password, token or anything after it", async () => {
    // A private GitHub file carries a token; it must not land in HA's file and its backups
    const link = "https://user:ghp_secret@raw.githubusercontent.com/a/b/c.yaml?token=abc#top";

    const got = await fetchBlueprintText({ link, fetchFn: answer(TEXT) });

    expect(got).toEqual({
      isOk: true,
      text: TEXT,
      sourceUrl: "https://raw.githubusercontent.com/a/b/c.yaml",
    });
  });

  it("asks for the copied text on a forum link without trying to load it", async () => {
    const fetchFn = answer(TEXT);

    const got = await fetchBlueprintText({
      link: "https://community.home-assistant.io/t/motion-light/123",
      fetchFn,
    });

    expect(got).toEqual({ isOk: false, problem: FETCH_PROBLEM.forum });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(isForumLink("https://example.com/t/1")).toBe(false);
  });

  it("refuses a link that is not http(s) before loading anything", async () => {
    const fetchFn = answer(TEXT);

    expect(await fetchBlueprintText({ link: "file:///x.yaml", fetchFn })).toEqual({
      isOk: false,
      problem: FETCH_PROBLEM.notHttp,
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("names the status of an error answer", async () => {
    const got = await fetchBlueprintText({
      link: "https://example.com/x.yaml",
      fetchFn: answer("gone", { status: 404 }),
    });

    expect(got).toEqual({ isOk: false, problem: FETCH_PROBLEM.status, status: 404 });
  });

  it("refuses a declared size over the limit without reading", async () => {
    const got = await fetchBlueprintText({
      link: "https://example.com/x.yaml",
      fetchFn: answer(TEXT, { headers: { "content-length": String(MAX_BLUEPRINT_BYTES + 1) } }),
    });

    expect(got).toEqual({ isOk: false, problem: FETCH_PROBLEM.tooLarge });
  });

  it("stops reading as soon as the body grows past the limit", async () => {
    let pulled = 0;
    const chunk = new Uint8Array(256 * 1024);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(chunk);
      },
    });

    const got = await fetchBlueprintText({
      link: "https://example.com/x.yaml",
      fetchFn: answer(body),
    });

    expect(got).toEqual({ isOk: false, problem: FETCH_PROBLEM.tooLarge });
    // 4 × 256 KiB = the limit; the fifth chunk passes it and nothing more is read
    expect(pulled).toBeLessThanOrEqual(7);
  });

  it("gives up after the time limit", async () => {
    const fetchFn: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });

    const got = await fetchBlueprintText({
      link: "https://example.com/x.yaml",
      fetchFn,
      timeLimitMs: 10,
    });

    expect(got).toEqual({ isOk: false, problem: FETCH_PROBLEM.timeout });
  });

  it("says the browser was not allowed when the network fails", async () => {
    const fetchFn: typeof fetch = async () => {
      throw new TypeError("Failed to fetch");
    };

    expect(await fetchBlueprintText({ link: "https://example.com/x.yaml", fetchFn })).toEqual({
      isOk: false,
      problem: FETCH_PROBLEM.blocked,
    });
  });

  it("calls an empty answer empty", async () => {
    const got = await fetchBlueprintText({
      link: "https://example.com/x.yaml",
      fetchFn: answer("  \n"),
    });

    expect(got).toEqual({ isOk: false, problem: FETCH_PROBLEM.empty });
  });
});

describe("readBlueprintFile", () => {
  it("reads the text of a file, without its name", async () => {
    const got = await readBlueprintFile(new File([TEXT], "../../secrets.yaml"));

    expect(got).toEqual({ isOk: true, text: TEXT, sourceUrl: null });
  });

  it("refuses a file over the limit before reading it", async () => {
    const file = new Blob(["x"]);
    Object.defineProperty(file, "size", { value: MAX_BLUEPRINT_BYTES + 1 });
    const text = vi.spyOn(file, "text");

    expect(await readBlueprintFile(file)).toEqual({
      isOk: false,
      problem: FETCH_PROBLEM.tooLarge,
    });
    expect(text).not.toHaveBeenCalled();
  });
});
