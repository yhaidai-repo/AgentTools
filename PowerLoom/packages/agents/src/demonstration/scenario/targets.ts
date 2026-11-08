import type { ScenarioStep, ScenarioTarget } from "./scenarioSchema";

// Playwright's own selectors for getByRole / getByLabel / getByText (case-insensitive substring): the browser tools take
// them as `target`, and refuse one that matches no element or more than one.
export function selectorOf(target: ScenarioTarget): string {
  if ("role" in target) {
    return `internal:role=${target.role}[name=${JSON.stringify(target.name)}i]`;
  }

  if ("label" in target) {
    return `internal:label=${JSON.stringify(target.label)}i`;
  }

  if ("option" in target) {
    return `css=select:has(option:text-is(${JSON.stringify(target.option)})) >> visible=true`;
  }

  return `internal:text=${JSON.stringify(target.text)}i`;
}

/** How the target reads in a report and in the browser tools' permission text. */
export function describeTarget(target: ScenarioTarget): string {
  if ("role" in target) {
    return `${target.role} "${target.name}"`;
  }

  if ("label" in target) {
    return `field labelled "${target.label}"`;
  }

  if ("option" in target) {
    return `dropdown with option "${target.option}"`;
  }

  return `text "${target.text}"`;
}

/** The step's target, for the steps that act on or point at an element. */
export function targetOf(step: ScenarioStep): ScenarioTarget | null {
  return "target" in step ? step.target : null;
}
