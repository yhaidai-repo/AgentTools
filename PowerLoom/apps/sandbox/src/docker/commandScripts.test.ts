import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CALL_SCRIPT, LOGIN_SHELL_FLAGS, PLAIN_SHELL_FLAGS } from "./commandScripts";

describe("the call script's shell", () => {
  it("takes the flags of the shell that runs the command from an argument the service fixes, not from the command", () => {
    assert.match(CALL_SCRIPT, /exec env -u BASH_ENV -u ENV bash \$3 "\$1"' bash "\$1" "\$3" "\$6"/);
    assert.doesNotMatch(CALL_SCRIPT, /exec bash -lc/);
  });

  it("is a login shell for the agent's commands and reads no profile or rc file for the runner's own", () => {
    assert.equal(LOGIN_SHELL_FLAGS, "-lc");
    assert.equal(PLAIN_SHELL_FLAGS, "--noprofile --norc -c");
  });
});
