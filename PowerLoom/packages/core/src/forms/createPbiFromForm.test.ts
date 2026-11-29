import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActionContext } from "../models/ActionContext";
import { createPbiFromForm, createdPbiHref } from "./createPbiFromForm";

function formOf(files: string[], repos: string[] = []): FormData {
  const form = new FormData();

  form.set("title", "Save fails");
  repos.forEach((repo) => form.append("repo", repo));
  files.forEach((name) => form.append("files", new File(["text"], name)));

  return form;
}

// A backend that refuses the files and repos whose name says so.
function backend(checked: { ok: true } | { ok: false; error: string } = { ok: true }) {
  const calls: string[] = [];
  const powerloom = {
    checkAttachments: async () => checked,
    createPbi: async () => (calls.push("create"), { ok: true, value: { adoId: 9 } }),
    savePbiRepos: async () => (calls.push("repos"), { ok: false, error: "Unknown repo." }),
    attachToPbi: async (_adoId: number, files: { fileName: string }[]) => {
      calls.push(files[0].fileName);

      return files[0].fileName.startsWith("bad") ? { ok: false, error: "Refused." } : { ok: true, value: ["ATT-1"] };
    },
  };

  return { calls, context: { powerloom, actor: "human" } as unknown as ActionContext };
}

describe("createPbiFromForm", () => {
  it("creates nothing when the backend would refuse a file", async () => {
    const { calls, context } = backend({ ok: false, error: "Too large." });

    assert.deepEqual(await createPbiFromForm(context, "synthetic", formOf(["big.txt"])), { ok: false, error: "Too large." });
    assert.deepEqual(calls, []);
  });

  it("keeps the PBI and its other files when a repo and a file are refused, and says which", async () => {
    const { calls, context } = backend();
    const created = await createPbiFromForm(context, "synthetic", formOf(["bad.txt", "notes.txt"], ["gone"]));

    assert.deepEqual(created, { ok: true, value: { adoId: 9, problem: "Unknown repo. bad.txt: Refused." } });
    assert.deepEqual(calls, ["create", "repos", "bad.txt", "notes.txt"]);
  });

  it("leaves the repos alone when none is chosen, so a child keeps its parent's", async () => {
    const { calls, context } = backend();
    const created = await createPbiFromForm(context, "synthetic", formOf([]));

    assert.deepEqual(created, { ok: true, value: { adoId: 9, problem: null } });
    assert.deepEqual(calls, ["create"]);
  });

  it("tells the new PBI's page what was refused", () => {
    assert.equal(createdPbiHref("/pbis/9", null), "/pbis/9");
    assert.equal(createdPbiHref("/pbis/9", "bad.txt: Refused."), "/pbis/9?problem=bad.txt%3A%20Refused.");
  });
});
