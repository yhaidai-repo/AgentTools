import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileNameProblem } from "./fileNameProblem";

const problemOf = (path: string) => fileNameProblem([{ path, content: Buffer.from("") }]);

describe("the name of a code file", () => {
  for (const path of ["main.TS", "lib/Helper.Js", "old.CJS", "view.TSX"]) {
    it(`may not be ${path}`, () => {
      assert.match(problemOf(path) ?? "", /extension is written in lower case/);
    });
  }

  for (const path of ["helper~1.ts", "HELPER~1.ts", "lib/HE12AB~2.js", "LIBRAR~1/helper.ts"]) {
    it(`may not look short, as ${path} does`, () => {
      assert.match(problemOf(path) ?? "", /looks like a short \(8\.3\) file name/);
    });
  }

  for (const path of ["main.ts", "Lib/Helper.ts", "file~backup.ts", "very-long-name~1.ts", "notes~1.md", "README.MD", "data.JSON"]) {
    it(`may be ${path}`, () => {
      assert.equal(problemOf(path), null);
    });
  }
});
