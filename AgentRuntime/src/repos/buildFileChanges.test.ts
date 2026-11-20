import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GitRunner } from "../models/GitRunner";
import { buildFileChanges } from "./buildFileChanges";

// A git that answers the commit log and the base's tree with nothing and the diff with the names (NUL-separated, as -z gives them).
function gitChanging(...paths: string[]): GitRunner {
  return async (args) => (args[0] === "diff" ? paths.map((path) => `${path}\0`).join("") : "");
}

describe("buildFileChanges", () => {
  it("flags a path with a newline or another control character in its name, which no person could read as it is", async () => {
    const found = await buildFileChanges(gitChanging("src/ok.ts", "docs/a\n- [x] approved.txt", "x\u0001.txt", "x\u007f.txt"), "/repo", "base", "tip");

    assert.deepEqual(found, ["docs/a\n- [x] approved.txt", "x\u0001.txt", "x\u007f.txt"]);
  });

  it("flags build entry points at any depth and in any case, and nothing else", async () => {
    const found = await buildFileChanges(gitChanging("a/MAKEFILE", "b/Build.PS1", "c/Tools.Psd1", "d/x.MSBUILD", "e/readme.md", "f/src/App.cs"), "/repo", "base", "tip");

    assert.deepEqual(found, ["a/MAKEFILE", "b/Build.PS1", "c/Tools.Psd1", "d/x.MSBUILD"]);
  });
});
