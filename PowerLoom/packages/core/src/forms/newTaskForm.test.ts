import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { newTaskFromForm, submittedTaskValues } from "./newTaskForm";

function formOf(fields: Record<string, string>): FormData {
  const form = new FormData();

  for (const [name, value] of Object.entries({ type: "research", title: "Why", description: "Find out", ...fields })) {
    form.set(name, value);
  }

  return form;
}

describe("newTaskFromForm", () => {
  it("writes no model for the agent's own, which posts an empty select", () => {
    assert.equal(newTaskFromForm(formOf({ model: "" })).model, null);
    assert.equal(newTaskFromForm(formOf({})).model, null);
  });

  it("passes a chosen model on as task_create's model", () => {
    assert.equal(newTaskFromForm(formOf({ model: "gpt-6.1-sol" })).model, "gpt-6.1-sol");
  });

  it("passes a typed PC checkout on trimmed, and none for an empty field", () => {
    assert.equal(newTaskFromForm(formOf({ pcCheckout: " D:/Projects/Repo " })).pcCheckout, "D:/Projects/Repo");
    assert.equal(newTaskFromForm(formOf({ pcCheckout: "" })).pcCheckout, null);
    assert.equal(newTaskFromForm(formOf({})).pcCheckout, null);
  });
});

describe("submittedTaskValues", () => {
  it("hands the chosen model back with a refused form, and none for the agent's own", () => {
    assert.equal(submittedTaskValues(formOf({ model: "claude-haiku-5-5" })).model, "claude-haiku-5-5");
    assert.equal(submittedTaskValues(formOf({ model: "" })).model, "");
  });

  it("hands the typed PC checkout back with a refused form", () => {
    assert.equal(submittedTaskValues(formOf({ pcCheckout: "D:/Projects/Repo " })).pcCheckout, "D:/Projects/Repo ");
  });
});

describe("the test suite fields", () => {
  function suiteForm(fields: Record<string, string>, features: string[] = []): FormData {
    const form = formOf({ type: "test", ...fields });

    features.forEach((feature) => form.append("suiteFeatures", feature));

    return form;
  }

  it("passes the chosen suite on as task_create's testSuite, with the suite repo to read", () => {
    const task = newTaskFromForm(suiteForm({ suiteMode: "regression", suiteRepo: "PowerLoom", suiteNotes: "" }, ["login", "billing"]));

    assert.deepEqual(task.testSuite, { mode: "regression", repo: "PowerLoom", features: ["login", "billing"], notes: [], build: "" });
    assert.deepEqual(task.repos, ["PowerLoom"]);
  });

  it("reads the notes one per line and the build typed", () => {
    const task = newTaskFromForm(suiteForm({ suiteMode: "build", suiteRepo: "PowerLoom", suiteNotes: "a.md\n\n b.md ", suiteBuild: " abc123 " }));

    assert.deepEqual(task.testSuite?.notes, ["a.md", "b.md"]);
    assert.equal(task.testSuite?.build, "abc123");
  });

  it("has no suite without a mode or for another type", () => {
    assert.equal(newTaskFromForm(suiteForm({ suiteMode: "", suiteRepo: "PowerLoom" })).testSuite, null);
    assert.equal(newTaskFromForm(formOf({ type: "research", suiteMode: "build", suiteRepo: "PowerLoom" })).testSuite, null);
  });

  it("hands the typed suite back with a refused form", () => {
    assert.deepEqual(submittedTaskValues(suiteForm({ suiteMode: "build", suiteRepo: "R", suiteNotes: "a.md", suiteBuild: "x" }, ["login"])).suite, { mode: "build", repo: "R", features: ["login"], notes: "a.md", build: "x" });
  });
});
