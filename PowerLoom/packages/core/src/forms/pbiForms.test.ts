import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActionContext } from "../models/ActionContext";
import { addConfluenceLinkFromForm, addPbiAttachmentFromForm, savePbiBranchFromForm, savePbiReposFromForm, savePbiSkillsFromForm, savePbiUserNotesFromForm } from "./pbiForms";

type Call = { name: string; args: unknown[] };

function recording(calls: Call[], refusal: string | null = null): ActionContext {
  const answer = (name: string, value: unknown) => async (...args: unknown[]) => {
    calls.push({ name, args });

    return refusal ? { ok: false, error: refusal } : { ok: true, value };
  };
  const powerloom = {
    attachToPbi: answer("attachToPbi", ["ATT-1", "ATT-2"]),
    savePbiRepos: answer("savePbiRepos", 2),
    savePbiSkills: answer("savePbiSkills", 1),
    savePbiUserNotes: answer("savePbiUserNotes", "kept"),
    addConfluenceLink: answer("addConfluenceLink", []),
    savePbiWorkBranch: answer("savePbiWorkBranch", { adoId: 7, branch: "feature/7-x", previousBranch: null, movedChildren: [], base: null }),
  };

  return { actor: "human", db: null, powerloom } as unknown as ActionContext;
}

function formOf(fields: [string, string | Blob][]): FormData {
  const form = new FormData();

  fields.forEach(([name, value]) => form.append(name, value));

  return form;
}

describe("savePbiReposFromForm", () => {
  it("sends every repo of the form to the PBI", async () => {
    const calls: Call[] = [];

    const saved = await savePbiReposFromForm(recording(calls), formOf([["adoId", "7"], ["repo", "PVS"], ["repo", "VAPI"]]));

    assert.deepEqual(calls, [{ name: "savePbiRepos", args: [7, ["PVS", "VAPI"]] }]);
    assert.deepEqual(saved, { ok: true, message: "Saved 2 repo(s). Research and design clone these." });
  });

  it("answers a refusal as the message", async () => {
    const saved = await savePbiReposFromForm(recording([], "Repo X is not in the catalog."), formOf([["adoId", "7"], ["repo", "X"]]));

    assert.deepEqual(saved, { ok: false, message: "Repo X is not in the catalog." });
  });
});

describe("savePbiSkillsFromForm", () => {
  it("pairs each skill with its reason", async () => {
    const calls: Call[] = [];

    await savePbiSkillsFromForm(recording(calls), formOf([["adoId", "7"], ["skill", "pvs-code-rules"], ["reason:pvs-code-rules", " C# change "], ["skill", "db-migration-scripts"]]));

    assert.deepEqual(calls, [{ name: "savePbiSkills", args: [{ adoId: 7, skills: [{ name: "pvs-code-rules", reason: "C# change" }, { name: "db-migration-scripts", reason: "" }] }] }]);
  });
});

describe("savePbiUserNotesFromForm", () => {
  it("sends the text with the text the page loaded", async () => {
    const calls: Call[] = [];

    const saved = await savePbiUserNotesFromForm(recording(calls), formOf([["adoId", "7"], ["text", "new"], ["loaded", "old"]]));

    assert.deepEqual(calls, [{ name: "savePbiUserNotes", args: [7, "new", "old"] }]);
    assert.equal(saved.ok, true);
  });
});

describe("addConfluenceLinkFromForm", () => {
  it("sends the link with why, and nothing for an empty why", async () => {
    const calls: Call[] = [];

    await addConfluenceLinkFromForm(recording(calls), formOf([["adoId", "7"], ["url", "https://x.atlassian.net/wiki/1"], ["why", ""]]));

    assert.deepEqual(calls, [{ name: "addConfluenceLink", args: [7, "https://x.atlassian.net/wiki/1", null] }]);
  });
});

describe("savePbiBranchFromForm", () => {
  it("sends no base when the form has no base field", async () => {
    const calls: Call[] = [];

    const saved = await savePbiBranchFromForm(recording(calls), formOf([["adoId", "7"], ["branch", "feature/7-x"]]));

    assert.deepEqual(calls, [{ name: "savePbiWorkBranch", args: [7, "feature/7-x", null] }]);
    assert.deepEqual(saved, { ok: true, message: "Saved: planning and implementation use feature/7-x from the next run on." });
  });

  it("clears the base with an empty base field and sets it with a name", async () => {
    const calls: Call[] = [];

    await savePbiBranchFromForm(recording(calls), formOf([["adoId", "7"], ["branch", "feature/7-x"], ["base", ""]]));
    await savePbiBranchFromForm(recording(calls), formOf([["adoId", "7"], ["branch", "feature/7-x"], ["base", "Production/7.267"]]));

    assert.deepEqual(calls.map((call) => call.args[2]), ["", "Production/7.267"]);
  });

  it("answers a refusal as the message", async () => {
    const saved = await savePbiBranchFromForm(recording([], "Run 7 is still working on PBI-7"), formOf([["adoId", "7"], ["branch", "feature/7-x"]]));

    assert.deepEqual(saved, { ok: false, message: "Run 7 is still working on PBI-7" });
  });
});

describe("addPbiAttachmentFromForm", () => {
  it("asks for a file when the form has none and calls nothing", async () => {
    const calls: Call[] = [];

    const added = await addPbiAttachmentFromForm(recording(calls), formOf([["adoId", "7"], ["file", new File([], "")]]));

    assert.deepEqual(added, { ok: false, message: "Choose, paste or drop a file." });
    assert.deepEqual(calls, []);
  });

  it("stores the files on the PBI and names their refs", async () => {
    const calls: Call[] = [];

    const added = await addPbiAttachmentFromForm(recording(calls), formOf([["adoId", "7"], ["file", new File(["a"], "a.txt", { type: "text/plain" })]]));

    assert.deepEqual(added, { ok: true, message: "Uploaded as ATT-1, ATT-2." });
    assert.deepEqual([calls[0].name, calls[0].args[0], calls[0].args[2]], ["attachToPbi", 7, { itemId: null, sourceUrl: null }]);
  });
});
