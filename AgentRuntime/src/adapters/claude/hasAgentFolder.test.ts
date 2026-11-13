import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasAgentFolder, isControlPath } from "./controlPaths";

describe("hasAgentFolder", () => {
  it("is true for a .claude or .codex part at any depth, in any case, with the dots, spaces and stream suffix a file system drops", () => {
    for (const path of [".claude", "sub/.claude", "a/b/.codex/x", "pkg/.Claude/x.md", String.raw`pkg\.CODEX\y`,"pkg/.claude./y.md", "pkg/.claude /y.md", "pkg/.claude::$DATA/y.md", ".claude/skills/x/SKILL.md"]) {
      assert.equal(hasAgentFolder(path), true, path);
    }
  });

  it("is true for .agents too, the Codex CLI's user-level skills folder, and it is a control path for the file tools", () => {
    for (const path of [".agents", "sub/.agents/skills/x/SKILL.md", "pkg/.AGENTS./y"]) {
      assert.equal(hasAgentFolder(path), true, path);
      assert.equal(isControlPath(path), true, path);
    }
  });

  it("is false for a name that only contains or resembles one", () => {
    for (const path of ["src/app.ts", "claude/x", "my.claude/x", ".claudex/x", "docs/.codexes", "a.claude", ""]) {
      assert.equal(hasAgentFolder(path), false, path);
    }
  });
});
