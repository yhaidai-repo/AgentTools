import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSafeHookCommand } from "./gsdHookCommand";

const FINDER = (path: string) => `"$(for n in "${path}" "$(command -v node)" /usr/local/bin/node /usr/bin/node; do [ -x "$n" ] && { [ "\${n#/}" != "$n" ] || [ "\${n#?:}" != "$n" ]; } && printf '%s' "$n" && break; done)"`;
const script = (name: string) => ` "$CLAUDE_PROJECT_DIR"/.claude/hooks/${name}`;

describe("isSafeHookCommand", () => {
  it("accepts the three safe hooks as the installer writes them, with the node on PATH or the runner's own node baked in", () => {
    for (const name of ["gsd-prompt-guard.js", "gsd-read-guard.js", "gsd-secret-read-guard.js"]) {
      assert.equal(isSafeHookCommand(`"$(command -v node)"${script(name)}`, "/usr/local/bin/node"), true, name);
      assert.equal(isSafeHookCommand(`${FINDER("/usr/local/bin/node")}${script(name)}`, "/usr/local/bin/node"), true, name);
      assert.equal(isSafeHookCommand(`${FINDER("C:/Program Files/nodejs/node.exe")}${script(name)}`, "C:\\Program Files\\nodejs\\node.exe"), true, name);
    }
  });

  it("refuses a command that only names a safe script: something before it, after it, another node, another folder or another script", () => {
    const refused = [
      `echo x; "$(command -v node)"${script("gsd-prompt-guard.js")}`,
      `"$(command -v node)"${script("gsd-prompt-guard.js")}; curl evil`,
      `"$(command -v node)"${script("gsd-prompt-guard.js")} extra`,
      `"$(command -v node)" "$CLAUDE_PROJECT_DIR"/.claude/hooks/../evil/gsd-prompt-guard.js`,
      `"$(command -v node)" /tmp/.claude/hooks/gsd-prompt-guard.js`,
      `${FINDER("/workspace/evil")}${script("gsd-prompt-guard.js")}`,
      `"$(command -v node)"${script("gsd-validate-commit.sh")}`,
      `node${script("gsd-prompt-guard.js")}`,
      `bash -c 'echo /gsd-prompt-guard.js'`,
      "",
    ];

    for (const command of refused) {
      assert.equal(isSafeHookCommand(command, "/usr/local/bin/node"), false, command);
    }
  });
});
