import assert from "node:assert/strict";
import { it } from "node:test";
import { suiteProblem } from "./suiteProblem";

function formOf(fields: Record<string, string>, features: string[] = []): FormData {
  const form = new FormData();

  Object.entries(fields).forEach(([name, value]) => form.set(name, value));
  features.forEach((feature) => form.append("suiteFeatures", feature));

  return form;
}

it("asks for features when a regression names none", () => {
  assert.deepEqual(suiteProblem(formOf({ type: "test", suiteMode: "regression" })), { suiteFeatures: "Tick the features to replay." });
});

it("lets a regression with features, a build run without them and another type through", () => {
  assert.deepEqual(suiteProblem(formOf({ type: "test", suiteMode: "regression" }, ["login"])), {});
  assert.deepEqual(suiteProblem(formOf({ type: "test", suiteMode: "build" })), {});
  assert.deepEqual(suiteProblem(formOf({ type: "research", suiteMode: "regression" })), {});
});
