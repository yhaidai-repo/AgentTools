import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { errorsOf, failureOf, rowsOf } from "./sqlOutput";

describe("sqlcmd output", () => {
  it("reads rows as trimmed cells and skips empty lines", () => {
    assert.deepEqual(rowsOf("m.User|2\r\n\r\nm.Role | 1\n"), [["m.User", "2"], ["m.Role", "1"]]);
  });

  it("joins each Msg line with the message after it", () => {
    const output = "Msg 2714, Level 16, State 6, Server x, Line 12\nThere is already an object named 'User'.\nMsg 102, Level 15, State 1, Server x, Line 3\nIncorrect syntax.";

    assert.deepEqual(errorsOf(output), [
      "Msg 2714, Level 16, State 6, Server x, Line 12: There is already an object named 'User'.",
      "Msg 102, Level 15, State 1, Server x, Line 3: Incorrect syntax.",
    ]);
  });

  it("keeps a connection error as one line", () => {
    assert.deepEqual(errorsOf("Sqlcmd: Error: Login failed for user 'sa'.\nsomething else"), ["Sqlcmd: Error: Login failed for user 'sa'."]);
  });

  it("reports at most 20 errors", () => {
    const output = Array.from({ length: 30 }, (_, index) => `Msg ${index}, Level 16\nbad`).join("\n");

    assert.equal(errorsOf(output).length, 20);
  });

  it("falls back to the cut output of a failed run that printed no sqlcmd error", () => {
    assert.deepEqual(failureOf("segfault"), ["segfault"]);
    assert.deepEqual(failureOf(""), ["sqlcmd failed without output"]);
    assert.equal(failureOf("x".repeat(900))[0].length, 500);
  });
});
