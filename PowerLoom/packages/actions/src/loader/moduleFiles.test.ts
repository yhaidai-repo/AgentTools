import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { moduleFiles } from "./moduleFiles";

const FOLDER = "file:///build/action/";
const files = ["main.ts", "lib/helper.ts", "lib/my helper.ts", "lib/50%.ts", "data.json", "notes.md", "unused.ts"].map((path) => ({
  path,
  content: Buffer.from(path),
}));

function filesOf(...specifiers: string[]) {
  return moduleFiles({ roots: [], modules: specifiers.map((specifier) => ({ specifier })) }, FOLDER, files);
}

describe("the files of an action's module graph", () => {
  it("are the folder's own that the graph lists, whatever else the graph holds", () => {
    const listed = filesOf(`${FOLDER}main.ts`, `${FOLDER}lib/my%20helper.ts`, `${FOLDER}lib/50%25.ts`, `${FOLDER}data.json`, "file:///sdk/index.ts");

    assert.ok(listed.ok);
    assert.deepEqual(listed.value.map((file) => file.path), ["main.ts", "lib/my helper.ts", "lib/50%.ts", "data.json"]);
  });

  // What a file system that ignores case, or knows short names, would answer with a file of another name.
  for (const path of ["Lib/helper.ts", "lib/Helper.ts", "lib/HELPER~1.ts", "missing.ts", "notes.md"]) {
    it(`can't hold ${path}`, () => {
      const listed = filesOf(`${FOLDER}main.ts`, `${FOLDER}${path}`);

      assert.deepEqual(listed, { ok: false, error: `"${path}" is imported, but the folder holds no code or JSON file of exactly that name.` });
    });
  }
});
