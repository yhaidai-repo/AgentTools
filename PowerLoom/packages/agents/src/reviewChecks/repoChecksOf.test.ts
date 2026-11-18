import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checksWithFallback } from "./repoChecksOf";

describe("checksWithFallback", () => {
  it("uses the checks the repo's settings list, whatever its build command is", () => {
    const checks = [{ name: "lint", command: "eslint {files}" }];

    assert.deepEqual(checksWithFallback({ build: "dotnet build", test: null }, { checks }), checks);
  });

  it("falls back to the build command, named build, for a repo with no checks", () => {
    assert.deepEqual(checksWithFallback({ build: "cd web && npm run build", test: "npm test" }, { checks: [] }), [{ name: "build", command: "cd web && npm run build" }]);
  });

  it("has none for a repo with neither", () => {
    assert.deepEqual(checksWithFallback({ build: null, test: "npm test" }, { checks: [] }), []);
  });
});
