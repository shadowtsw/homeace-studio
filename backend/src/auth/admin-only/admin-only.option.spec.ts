import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ADMIN_ONLY_OFF_TEXT, isAdminOnlyOn } from "./admin-only.option";

describe("isAdminOnlyOn", () => {
  let folder = "";
  let file = "";
  const warn = jest.fn();

  beforeEach(() => {
    warn.mockReset();
    folder = mkdtempSync(join(tmpdir(), "homeace-options-"));
    file = join(folder, "options.json");
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it("is off only when the option says false, and the log says so", () => {
    writeFileSync(file, '{"admin_only": false}');

    expect(isAdminOnlyOn({ file, logger: { warn } })).toBe(false);
    expect(warn).toHaveBeenCalledWith(ADMIN_ONLY_OFF_TEXT);
  });

  it.each(['{"admin_only": true}', "{}", '{"admin_only": null}', '{"admin_only": "false"}'])(
    "is on without a word with %s",
    (text) => {
      writeFileSync(file, text);

      expect(isAdminOnlyOn({ file, logger: { warn } })).toBe(true);
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it.each(["", "admin_only: false", "false", "[false]", "null"])(
    "is on, with a line in the log, when the file cannot be read: %s",
    (text) => {
      writeFileSync(file, text);

      expect(isAdminOnlyOn({ file, logger: { warn } })).toBe(true);
      expect(warn).toHaveBeenCalledTimes(1);
    },
  );

  it("is on, with a line in the log, without the file", () => {
    expect(isAdminOnlyOn({ file, logger: { warn } })).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ENOENT"));
  });
});
