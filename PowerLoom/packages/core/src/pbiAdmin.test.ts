import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsePbiReference } from "./pbiAdmin";

describe("parsePbiReference", () => {
  it("reads an id, with or without the # or the PBI- a person types", () => {
    assert.deepEqual(["102", "#102", "PBI-102", "pbi-102", " 102 "].map(parsePbiReference), [102, 102, 102, 102, 102]);
  });

  it("reads the links to a PBI", () => {
    assert.deepEqual(["https://dev.azure.com/o/p/_workitems/edit/7", "http://localhost:3601/pbis/8", "https://x/y?id=9"].map(parsePbiReference), [7, 8, 9]);
  });

  it("reads every shape of an Azure DevOps work item link, with a trailing path or query", () => {
    const links = [
      "https://dev.azure.com/org/Project%20X/_workitems/edit/41776",
      "https://dev.azure.com/org/Project/_workitems/edit/41776/",
      "https://dev.azure.com/org/Project/_workitems/edit/41776?fullScreen=true#comments",
      "https://dev.azure.com/org/Project/_workitems/41776",
      "https://dev.azure.com/org/Project/_boards/board/t/Team/Backlog%20items/?workitem=41776",
      "https://org.visualstudio.com/Project/_backlogs/backlog/Team/Backlog%20items?showParents=true&workitem=41776"
    ];

    assert.deepEqual(links.map(parsePbiReference), links.map(() => 41776));
  });

  it("leaves what is no PBI as null", () => {
    assert.equal(parsePbiReference("PBI-"), null);
    assert.equal(parsePbiReference("abc"), null);
  });
});
