import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TestSuiteFormValues } from "@powerloom/core";
import { TestSuiteFields } from "./TestSuiteFields";

// The component's JSX compiles to React.createElement under tsx, which expects React in scope.
(globalThis as { React?: unknown }).React = React;

const choices = [{ repo: "Api", features: ["billing", "login"] }, { repo: "Web", features: [] }];
const none: TestSuiteFormValues = { mode: "", repo: "", features: [], notes: "", build: "" };

const render = (initial: TestSuiteFormValues, problem?: string) => renderToStaticMarkup(createElement(TestSuiteFields, { choices, initial, problem, onModeChange: () => undefined }));

it("shows only the choice of use until one is made", () => {
  const html = render(none);

  assert.match(html, /name="suiteMode"/);
  assert.doesNotMatch(html, /suiteRepo|suiteFeatures/);
});

it("offers the repo's saved features for a regression, ticking those given, and no build fields", () => {
  const html = render({ ...none, mode: "regression", repo: "Api", features: ["login"] });

  assert.match(html, /name="suiteFeatures" value="billing"\/>/);
  assert.match(html, /name="suiteFeatures" checked="" value="login"/);
  assert.doesNotMatch(html, /suiteNotes|suiteBuild/);
});

it("adds the notes and build fields for a build run, and says when a repo has no features", () => {
  const html = render({ ...none, mode: "build", repo: "Web" });

  assert.match(html, /name="suiteNotes"/);
  assert.match(html, /name="suiteBuild"/);
  assert.match(html, /This repo has no saved features yet\./);
});

it("keeps a ticked feature the repo no longer lists, and shows the problem under the features", () => {
  const html = render({ ...none, mode: "regression", repo: "Api", features: ["old"] }, "Tick the features to replay.");

  assert.match(html, /checked="" value="old"/);
  assert.match(html, /field-problem">Tick the features to replay\./);
});
