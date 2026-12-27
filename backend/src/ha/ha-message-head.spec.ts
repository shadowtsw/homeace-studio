import { readMessageHead } from "./ha-message-head";

describe("readMessageHead", () => {
  it("names the id and whether it answers a command", () => {
    expect(readMessageHead('{"id":12,"type":"result","success":true}')).toEqual({
      id: 12,
      sender: "12",
      isAnswer: true,
    });
    expect(readMessageHead('{ "id" : 7, "type": "event", "event": {} }')).toEqual({
      id: 7,
      sender: "7",
      isAnswer: false,
    });
  });

  it("says unknown when the head names no id, and reads only the head", () => {
    expect(readMessageHead('{"type":"event"}')).toEqual({
      id: undefined,
      sender: "unknown",
      isAnswer: false,
    });
    expect(readMessageHead(`${" ".repeat(80)}{"id":3,"type":"result"}`).id).toBeUndefined();
  });
});
