import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fixConfirmMessage, fixableComments } from "./fixTaskComments";

const comment = (id: string, status: string, bodyMd = "Rename this") => ({ id, filePath: "src/A.cs", startLine: 12, status, bodyMd });

describe("fix task comments", () => {
  it("takes the open and answered comments and leaves the settled ones", () => {
    const statuses = ["open", "answered", "fixed", "withdrawn", "outdated"].map((status) => comment(status, status));

    assert.deepEqual(fixableComments(statuses).map((entry) => entry.id), ["open", "answered"]);
  });

  it("lists every comment in the confirm with its place and gist, and the branch it works on", () => {
    const message = fixConfirmMessage([comment("RC-1-001", "open", "**Blocker**: rename `x`"), comment("RC-1-002", "answered")], "feature/x");

    assert.match(message, /^2 comments go into one fix task on feature\/x/);
    assert.match(message, /never pushes/);
    assert.match(message, /the comments that don't fit its size stay open for the next fix task/);
    assert.match(message, /RC-1-001 · src\/A\.cs L12 · Blocker: rename x\nRC-1-002 · src\/A\.cs L12 · Rename this$/);
  });

  it("says one comment in the singular and cuts a long list", () => {
    assert.match(fixConfirmMessage([comment("RC-1-001", "open")], "main"), /^1 comment goes into/);

    const many = Array.from({ length: 30 }, (_, index) => comment(`RC-1-${index}`, "open"));
    const message = fixConfirmMessage(many, "main");

    assert.match(message, /RC-1-24 /);
    assert.doesNotMatch(message, /RC-1-25 /);
    assert.match(message, /…and 5 more$/);
  });
});
