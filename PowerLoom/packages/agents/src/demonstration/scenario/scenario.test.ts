import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectorOf } from "./targets";
import { validateScenario } from "./validateScenario";

const ORIGINS = ["https://app.example.test"];

function scenario(overrides: Record<string, unknown> = {}) {
  return {
    name: "save-hosts",
    title: "Save the package hosts",
    startUrl: "https://app.example.test/settings",
    steps: [
      { action: "click", target: { role: "tab", name: "Data access" }, caption: "Open Data access" },
      { action: "type", target: { label: "Package hosts" }, text: "packages.example.test" },
      { action: "click", target: { role: "button", name: "Save" } },
      { action: "wait", text: "Saved." },
    ],
    endState: { path: "/settings", visibleText: ["Saved."] },
    ...overrides,
  };
}

function signIn(overrides: Record<string, unknown> = {}) {
  return { fields: [{ target: { label: "Password" }, valueName: "app-dev-password" }], signedInText: "Signed in as", ...overrides };
}

describe("scenario validation", () => {
  it("accepts a dropdown found by one of its options", () => {
    const result = validateScenario(scenario({ steps: [{ action: "select", target: { option: "Medicare discrapancy" }, value: "Medicare discrapancy" }] }), ORIGINS);

    assert.ok("scenario" in result, JSON.stringify(result));
    assert.equal(selectorOf({ option: "Medicare discrapancy" }), 'css=select:has(option:text-is("Medicare discrapancy")) >> visible=true');
  });

  it("accepts a scenario with targets by role, label and text inside the allowed origins", () => {
    const result = validateScenario(scenario(), ORIGINS);

    assert.ok("scenario" in result, JSON.stringify(result));
    assert.equal(result.scenario.steps.length, 4);
    assert.equal(result.scenario.steps[1].action === "type" && result.scenario.steps[1].submit, false);
  });

  it("accepts 20 typical steps: clicks, typed texts, two highlights and a caption", () => {
    const click = { action: "click", target: { role: "button", name: "Save" } };
    const type = { action: "type", target: { label: "Notes" }, text: "y".repeat(30) };
    const highlight = { action: "highlight", target: { text: "Saved." } };
    const steps = [...Array(14).fill(click), ...Array(3).fill(type), highlight, highlight, { action: "caption", text: "Done" }];
    const result = validateScenario(scenario({ steps }), ORIGINS);

    assert.equal(steps.length, 20);
    assert.ok("scenario" in result, JSON.stringify(result));
  });

  it("accepts a sign-in by secret names", () => {
    const result = validateScenario(scenario({ signIn: signIn() }), ORIGINS);

    assert.ok("scenario" in result, JSON.stringify(result));
    assert.equal(result.scenario.signIn?.fields[0].valueName, "app-dev-password");
  });

  it("refuses a sign-in page outside the allowed origins", () => {
    const result = validateScenario(scenario({ signIn: signIn({ url: "https://login.other.test/" }) }), ORIGINS);

    assert.ok("problems" in result);
    assert.match(result.problems.join(), /login.other.test.*outside/);
  });

  it("refuses a sign-in that carries a value instead of a name, or no proof of the login", () => {
    const withValue = signIn({ fields: [{ target: { label: "Password" }, valueName: "my pass word!" }] });
    const withField = signIn({ fields: [{ target: { label: "Password" }, valueName: "app-dev-password", value: "secret" }] });
    const withoutProof = signIn({ signedInText: undefined });

    assert.ok("problems" in validateScenario(scenario({ signIn: withValue }), ORIGINS));
    assert.ok("problems" in validateScenario(scenario({ signIn: withField }), ORIGINS));
    assert.ok("problems" in validateScenario(scenario({ signIn: withoutProof }), ORIGINS));
  });

  it("refuses coordinates, snapshot refs and unknown actions instead of a reader-visible target", () => {
    const coordinates = validateScenario(scenario({ steps: [{ action: "click", target: { x: 10, y: 20 } }] }), ORIGINS);
    const ref = validateScenario(scenario({ steps: [{ action: "click", target: { ref: "e12" } }] }), ORIGINS);
    const zoom = validateScenario(scenario({ steps: [{ action: "zoom", target: { text: "Save" } }] }), ORIGINS);

    assert.ok("problems" in coordinates);
    assert.ok("problems" in ref);
    assert.ok("problems" in zoom);
  });

  it("refuses pages outside the task's allowed origins", () => {
    const start = validateScenario(scenario({ startUrl: "https://other.example.test/" }), ORIGINS);
    const navigate = validateScenario(scenario({ steps: [{ action: "navigate", url: "https://app.example.test.attacker.test/" }] }), ORIGINS);

    assert.ok("problems" in start && start.problems.some((problem) => problem.includes("outside")));
    assert.ok("problems" in navigate && navigate.problems.some((problem) => problem.includes("outside")));
  });

  it("refuses more than 20 steps, an end state without text and an over-long caption", () => {
    const steps = Array.from({ length: 21 }, () => ({ action: "press", key: "Tab" }));

    assert.ok("problems" in validateScenario(scenario({ steps }), ORIGINS));
    assert.ok("problems" in validateScenario(scenario({ endState: { visibleText: [] } }), ORIGINS));
    assert.ok("problems" in validateScenario(scenario({ steps: [{ action: "caption", text: "x".repeat(81) }] }), ORIGINS));
  });

  it("refuses a plan whose worst case runs past the GIF's duration limit", () => {
    const steps = Array.from({ length: 20 }, () => ({ action: "type", target: { label: "Notes" }, text: "y".repeat(120) }));
    const result = validateScenario(scenario({ steps }), ORIGINS);

    assert.ok("problems" in result);
    assert.match(result.problems.join(" "), /limit is 75 s/);
  });
});

describe("targets", () => {
  it("become Playwright's role, label and text selectors with quoted names", () => {
    assert.equal(selectorOf({ role: "button", name: "Save \"all\"" }), "internal:role=button[name=\"Save \\\"all\\\"\"i]");
    assert.equal(selectorOf({ label: "Package hosts" }), "internal:label=\"Package hosts\"i");
    assert.equal(selectorOf({ text: "Saved." }), "internal:text=\"Saved.\"i");
  });
});
