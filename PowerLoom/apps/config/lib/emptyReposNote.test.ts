import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyReposNote } from "./emptyReposNote";

describe("the empty Repositories list's note", () => {
  it("offers a local repo or connecting a source, and promises no sync, without either integration", () => {
    const note = emptyReposNote({ ado: false, github: false });

    assert.equal(note, "No repositories yet: add a local repo above, or connect Azure DevOps or GitHub on Integrations.");
    assert.doesNotMatch(note, /sync/i);
  });

  it("names only the connected source, and what it does", () => {
    assert.equal(emptyReposNote({ ado: true, github: false }), "No repositories yet: add a local repo above; Azure DevOps ones are listed by the PBI sync, once it is on.");
    assert.equal(emptyReposNote({ ado: false, github: true }), "No repositories yet: add a local repo above; GitHub ones are fetched hourly, or with Fetch repos now on Integrations.");
  });

  it("names both when the vault has both", () => {
    assert.match(emptyReposNote({ ado: true, github: true }), /Azure DevOps ones.*; GitHub ones/);
  });
});
