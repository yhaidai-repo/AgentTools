import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shortBuildError } from "./shortBuildError";

describe("a build error in the list", () => {
  it("loses the builds folder and a staging folder", () => {
    const error = "EACCES: permission denied, mkdir '/action-builds/acaa9fc4/1f2e/.staging-Xy12'";

    assert.equal(shortBuildError(error), "EACCES: permission denied, mkdir '…'");
  });

  it("keeps a file's name and place in it, whatever folder held it", () => {
    const error = "error at file:///tmp/powerloom-action-ab12/work/action/main.ts:5:3 and /app/PowerLoom/packages/action-sdk/src/index.ts:1:1";

    assert.equal(shortBuildError(error), "error at main.ts:5:3 and index.ts:1:1");
  });

  it("loses a Windows folder too", () => {
    const error = "cannot open C:\\Users\\someone\\Temp\\work\\main.ts or file:///C:/Users/someone/Temp";

    assert.equal(shortBuildError(error), "cannot open main.ts or …");
  });

  it("leaves a web address, a path inside the action and ordinary text", () => {
    const error = 'Import "https://deno.land/x/mod.ts" is refused in lib/util.ts: reads and/or writes // see "actions/echo/main.ts".';

    assert.equal(shortBuildError(error), error);
  });

  it("is cut to a screenful", () => {
    assert.equal(shortBuildError("x".repeat(900)), `${"x".repeat(500)}…`);
  });
});
