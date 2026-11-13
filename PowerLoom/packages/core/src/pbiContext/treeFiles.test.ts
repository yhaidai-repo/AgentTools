import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deletedTaskNoteOf, executionFolderIn, orphanResultFileOf, resultFileOf, taskFolderOf } from "./treeFiles";

describe("treeFiles", () => {
  it("keeps a task's runs and files in the folder beside its note", () => {
    assert.equal(taskFolderOf("pbi/PBI-9-x/management/RT-9-001.md"), "pbi/PBI-9-x/management/RT-9-001");
    assert.equal(resultFileOf("pbi/PBI-9-x/management/RT-9-001.md", 2085), "pbi/PBI-9-x/management/RT-9-001/RUN-2085/result.md");
    assert.equal(resultFileOf("tasks/WT-004.md", 7), "tasks/WT-004/RUN-7/result.md");
  });

  it("finds a work item's executions and the results of its deleted tasks in its folder", () => {
    assert.equal(executionFolderIn("pbi/PBI-9-x/PBI-9.md", "FL-3", "FX-12"), "pbi/PBI-9-x/flows/FL-3/FX-12");
    assert.equal(orphanResultFileOf("pbi/PBI-9-x/PBI-9.md", 2085), "pbi/PBI-9-x/management/RUN-2085/result.md");
    assert.equal(resultFileOf(deletedTaskNoteOf("RT-9-001", "pbi/PBI-9-x/PBI-9.md", null), 2085), "pbi/PBI-9-x/management/RT-9-001/RUN-2085/result.md");
    assert.equal(deletedTaskNoteOf("RT-9-002", "pbi/PBI-9-x/PBI-9.md", { flowId: "FL-3", executionId: "FX-12" }), "pbi/PBI-9-x/flows/FL-3/FX-12/RT-9-002.md");
    assert.equal(deletedTaskNoteOf("WT-004", null, null), "tasks/WT-004.md");
  });
});
