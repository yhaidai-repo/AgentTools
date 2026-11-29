import type { BugText } from "./models/BugText";

const SECTIONS: { part: keyof BugText; heading: string }[] = [
  { part: "reproSteps", heading: "Repro steps" },
  { part: "expectedResult", heading: "Expected result" },
  { part: "actualResult", heading: "Actual result" },
];

// A work item has no field for a bug's repro steps and results, so they are headed sections of a description, as the
// Azure DevOps sync keeps Repro Steps. Level 3, so they stay under the note's "## Description". Null when the bug says
// nothing.
export function bugDescription(bug: BugText): string | null {
  const sections = SECTIONS.flatMap(({ part, heading }) => headedSection(heading, bug[part].trim()));

  return sections.length > 0 ? sections.join("\n\n") : null;
}

function headedSection(heading: string, text: string): string[] {
  return text === "" ? [] : [`### ${heading}\n\n${text}`];
}
