import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { outsideLabel } from "./outsideLabel";

describe("outsideLabel", () => {
  it("names each outside system the agents read", () => {
    assert.deepEqual(["sql-server", "azure", "mongo", "devhub", "confluence", "ado"].map(outsideLabel), ["SQL Server", "Azure", "Mongo", "DevHub", "Confluence", "Azure DevOps"]);
  });

  it("keeps the component id of a system it has no name for", () => {
    assert.equal(outsideLabel("elastic"), "elastic");
  });
});
