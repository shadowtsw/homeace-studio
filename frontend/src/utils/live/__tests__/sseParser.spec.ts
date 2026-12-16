import { describe, expect, it } from "vitest";

import { createSseParser, MAX_PENDING_CHARS } from "../sseParser";

function collect(): { messages: string[]; push: (chunk: string) => void } {
  const messages: string[] = [];
  const { push } = createSseParser((data) => messages.push(data));
  return { messages, push };
}

describe("createSseParser (live stream in the container)", () => {
  it("passes on the data of default events, as EventSource does", () => {
    const { messages, push } = collect();

    push('id: 1\ndata: {"type":"changed","seq":1}\n\n');

    expect(messages).toEqual(['{"type":"changed","seq":1}']);
  });

  it("ignores the heartbeat, its own event type, and comments", () => {
    const { messages, push } = collect();

    push("event: ping\ndata: {}\n\n: keep-alive\n\n");

    expect(messages).toEqual([]);
  });

  it("puts an event back together from pieces, also inside a line", () => {
    const { messages, push } = collect();

    push('data: {"type":"ru');
    push('n","entityId":"automation.x"}\n');
    expect(messages).toEqual([]);
    push("\n");

    expect(messages).toEqual(['{"type":"run","entityId":"automation.x"}']);
  });

  it("reads \\r\\n line ends split between two pieces as one line end", () => {
    const { messages, push } = collect();

    push("data: a\r");
    push("\n\r");
    push("\n");

    expect(messages).toEqual(["a"]);
  });

  it("joins several data lines with a line break", () => {
    const { messages, push } = collect();

    push("data: one\ndata: two\n\n");

    expect(messages).toEqual(["one\ntwo"]);
  });

  it("drops a line that never ends instead of growing without limit", () => {
    const { messages, push } = collect();

    push(`data: ${"x".repeat(MAX_PENDING_CHARS + 1)}`);
    push("\n\ndata: next\n\n");

    expect(messages).toEqual(["next"]);
  });
});
