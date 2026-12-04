import assert from "node:assert/strict";
import { it } from "node:test";
import { APPROVE_REASON, approveInputOf, regressionStartedMessage, regressionTaskInputOf, retireInputOf } from "./testCaseChanges";

it("makes a regression task of type test with the suite block's input and the repo to read", () => {
  const input = regressionTaskInputOf("work", { repo: "PowerLoom", features: ["login", "billing"] });

  assert.equal(input.type, "test");
  assert.deepEqual(input.testSuite, { mode: "regression", repo: "PowerLoom", features: ["login", "billing"], notes: [], build: "" });
  assert.deepEqual(input.repos, ["PowerLoom"]);
  assert.ok(input.title.length <= 120);
});

it("keeps a long feature list within the title's limit", () => {
  const features = Array.from({ length: 30 }, (_, index) => `feature-number-${index}`);

  assert.equal(regressionTaskInputOf("work", { repo: "R", features }).title.length, 120);
});

it("approves with activate and a reason, and retires with the person's reason", () => {
  assert.deepEqual(approveInputOf("work", { repo: "R", id: "CASE-001" }), { vault: "work", repo: "R", id: "CASE-001", activate: true, changeReason: APPROVE_REASON });
  assert.deepEqual(retireInputOf("work", { repo: "R", id: "CASE-001", reason: "gone" }), { vault: "work", repo: "R", id: "CASE-001", reason: "gone" });
});

it("names a single feature, else counts them", () => {
  assert.equal(regressionStartedMessage({ repo: "R", features: ["login"] }), "Regression of login started.");
  assert.equal(regressionStartedMessage({ repo: "R", features: ["a", "b"] }), "Regression of 2 features started.");
});
