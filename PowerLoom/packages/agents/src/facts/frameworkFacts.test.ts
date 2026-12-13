import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

async function factsSection(): Promise<string> {
  const framework = await readFile(new URL("../../prompts/_framework.md", import.meta.url), "utf8");
  const start = framework.indexOf("## Facts");

  return framework.slice(start, framework.indexOf("## When something fails", start));
}

describe("the framework's Facts section", () => {
  it("says a defect, bug or risk is not a fact and names the kind that offers the right register", async () => {
    const section = await factsSection();

    assert.match(section, /A defect, bug or risk you found is not a\s+fact/);
    assert.match(section, /`kind: known-issue`/);
    assert.match(section, /`kind: open-question`/);
  });

  it("asks for at most two claims before a run ends, after checking the facts register, and never a plan or status", async () => {
    const section = await factsSection();

    assert.match(section, /Before you end a run that read code or data to prove something/);
    assert.match(section, /at most 2 claims/);
    assert.match(section, /project's facts already hold/);
    assert.match(section, /never a\s+plan or a task's status/);
    assert.match(section, /Evidence only in part is no reason to skip it/);
    assert.match(section, /already reported it as a finding or a bug, do not propose it/);
  });

  it("tells the agent to skip a claim that waits for the user in the project-facts block", async () => {
    const section = await factsSection();

    assert.match(section, /any waiting for the user in `<project-facts>`/);
  });
});
