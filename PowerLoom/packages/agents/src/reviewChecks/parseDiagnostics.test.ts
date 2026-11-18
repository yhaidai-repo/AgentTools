import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseDiagnostics } from "./parseDiagnostics";

const context = { workspaceFolders: ["orders", "orders-base"], cdFolder: null };

describe("parseDiagnostics", () => {
  it("reads path(line,col): severity ID: message, cutting the sandbox folder from an absolute path and the project from the message", () => {
    const [finding] = parseDiagnostics(["/workspace/orders/src/Api/Handler.cs(42,13): warning CS0168: The variable 'ex' is declared but never used [/workspace/orders/src/Api/Api.csproj]"], context);

    assert.deepEqual(finding, { path: "src/Api/Handler.cs", line: 42, severity: "warning", id: "CS0168", message: "The variable 'ex' is declared but never used" });
  });

  it("reads what a real MSBuild run in the sandbox image printed (each warning three times: inline, restated, in the summary)", () => {
    const lines = [
      "/workspace/app/Program.cs(1,87): warning CS8602: Dereference of a possibly null reference. [/workspace/app/app.csproj]",
      "/workspace/app/Program.cs(1,36): warning CS0168: The variable 'unused' is declared but never used [/workspace/app/app.csproj]",
    ];

    assert.deepEqual(parseDiagnostics(lines, { workspaceFolders: ["app"], cdFolder: null }).map((finding) => [finding.path, finding.line, finding.id]), [["Program.cs", 1, "CS8602"], ["Program.cs", 1, "CS0168"]]);
  });

  it("reads path(line): error ID: message with no column", () => {
    const [finding] = parseDiagnostics(["src/app.ts(7): error TS2322: Type 'string' is not assignable to type 'number'."], context);

    assert.deepEqual(finding, { path: "src/app.ts", line: 7, severity: "error", id: "TS2322", message: "Type 'string' is not assignable to type 'number'." });
  });

  it("reads path:line:col: severity ID message, and takes a trailing [rule] as the id when there is no leading code", () => {
    const findings = parseDiagnostics(["lib/util.c:10:5: warning: unused variable 'x' [-Wunused-variable]", "web/a.js:3:1: warning no-unused-vars 'y' is defined but never used"], context);

    assert.deepEqual(findings.map((finding) => [finding.path, finding.line, finding.id, finding.message]), [
      ["lib/util.c", 10, "-Wunused-variable", "unused variable 'x'"],
      ["web/a.js", 3, "", "no-unused-vars 'y' is defined but never used"],
    ]);
  });

  it("reads a line number with no column", () => {
    const [finding] = parseDiagnostics(["main.py:12: warning: Name 'x' is not defined"], context);

    assert.equal(finding.line, 12);
    assert.equal(finding.severity, "warning");
  });

  it("reads a Windows path with backslashes and a drive, and names a relative path from the folder a cd put the command in", () => {
    const [absolute] = parseDiagnostics(["C:\\work\\src\\A.cs(1,1): warning CS1: m"], context);
    const [relative] = parseDiagnostics(["src\\A.cs(1,1): warning CS1: m"], { workspaceFolders: [], cdFolder: "Signals" });

    assert.equal(absolute.path, "C:/work/src/A.cs");
    assert.equal(relative.path, "Signals/src/A.cs");
  });

  it("gives the same finding for the head's and the base's folder, so the two runs compare equal", () => {
    const [head] = parseDiagnostics(["/workspace/orders/a.cs(1,1): warning W1: see /workspace/orders/b.cs [/workspace/orders/o.csproj]"], context);
    const [base] = parseDiagnostics(["/workspace/orders-base/a.cs(9,1): warning W1: see /workspace/orders-base/b.cs [/workspace/orders-base/o.csproj]"], context);

    assert.deepEqual([head.path, head.id, head.message], [base.path, base.id, base.message]);
  });

  it("ignores lines that are not findings", () => {
    assert.deepEqual(parseDiagnostics(["Build succeeded.", "    0 Warning(s)", "warning: something general", "error: no file or line", ""], context), []);
  });
});
