import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseRef } from "./refParser";

describe("parseRef", () => {
  it("classifies a PBI and each of its versions", () => {
    assert.deepEqual(parseRef("PBI-123"), { family: "PBI", id: "123" });
    assert.deepEqual(parseRef("PBI-123:refinement"), { family: "PBI", id: "123", version: "refinement" });
    assert.deepEqual(parseRef("PBI-123:plan"), { family: "PBI", id: "123", version: "plan" });
    assert.deepEqual(parseRef("PBI-123:build"), { family: "PBI", id: "123", version: "build" });
    assert.deepEqual(parseRef("PBI-123:design"), { family: "PBI", id: "123", version: "design" });
    assert.deepEqual(parseRef("PBI-123:estimate"), { family: "PBI", id: "123", version: "estimate" });
  });

  it("classifies a task by its item id, with or without its plan or build", () => {
    assert.deepEqual(parseRef("TASK-DT-123-001"), { family: "TASK", id: "DT-123-001" });
    assert.deepEqual(parseRef("TASK-RT-0003"), { family: "TASK", id: "RT-0003" });
    assert.deepEqual(parseRef("TASK-GT-7:plan"), { family: "TASK", id: "GT-7", version: "plan" });
    assert.deepEqual(parseRef("TASK-GT-7:build"), { family: "TASK", id: "GT-7", version: "build" });
  });

  it("reads a bare item id as a task, as hand-offs and older contexts list it", () => {
    assert.deepEqual(parseRef("DT-123-001"), { family: "TASK", id: "DT-123-001" });
    assert.deepEqual(parseRef("F-12"), { family: "TASK", id: "F-12" });
    assert.deepEqual(parseRef("Q-123-001"), { family: "TASK", id: "Q-123-001" });
  });

  it("classifies runs, executions, uploads, drafts, test cases and the legacy RESULT", () => {
    assert.deepEqual(parseRef("RUN-45"), { family: "RUN", id: "45" });
    assert.deepEqual(parseRef("FX-001"), { family: "FX", id: "001" });
    assert.deepEqual(parseRef("ATT-9"), { family: "ATT", id: "9" });
    assert.deepEqual(parseRef("DRAFT-3"), { family: "DRAFT", id: "3" });
    assert.deepEqual(parseRef("TC-55012"), { family: "TC", id: "55012" });
    assert.deepEqual(parseRef("RESULT-17"), { family: "RESULT", id: "17" });
  });

  it("classifies a test case by its number, with the repo that qualifies it, before a bare item id", () => {
    assert.deepEqual(parseRef("CASE-14"), { family: "CASE", id: "14" });
    assert.deepEqual(parseRef("CASE-014"), { family: "CASE", id: "14" });
    assert.deepEqual(parseRef("AgentTools/CASE-3"), { family: "CASE", id: "3", repo: "AgentTools" });
    assert.deepEqual(parseRef("agent-tools.v2/case-3"), { family: "CASE", id: "3", repo: "agent-tools.v2" });
    assert.equal(parseRef("CASE-"), null);
    assert.equal(parseRef("a b/CASE-3"), null);
  });

  it("ignores case and surrounding spaces", () => {
    assert.deepEqual(parseRef(" pbi-7:PLAN "), { family: "PBI", id: "7", version: "plan" });
    assert.deepEqual(parseRef("task-dt-1-002:Build"), { family: "TASK", id: "DT-1-002", version: "build" });
    assert.deepEqual(parseRef("run-12"), { family: "RUN", id: "12" });
    assert.deepEqual(parseRef("fx-3"), { family: "FX", id: "3" });
    assert.deepEqual(parseRef("result-4"), { family: "RESULT", id: "4" });
    assert.deepEqual(parseRef("rt-0003"), { family: "TASK", id: "RT-0003" });
  });

  it("classifies nothing it doesn't know", () => {
    assert.equal(parseRef(""), null);
    assert.equal(parseRef("hello"), null);
    assert.equal(parseRef("PBI-"), null);
    assert.equal(parseRef("PBI-7:history"), null);
    assert.equal(parseRef("TASK-DT-1:design"), null);
    assert.equal(parseRef("RUN-x"), null);
    assert.equal(parseRef("shop/orders/note.md"), null);
  });
});
