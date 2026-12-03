import type { ParsedRef } from "../models/ParsedRef";
import type { RefFamily } from "../models/RefFamily";

const ITEM_ID = /[A-Z]+(?:-\d+)+/.source;

// The first rule that matches classifies the reference, so the prefixed families come before a bare item id.
const RULES: readonly (readonly [RefFamily, RegExp])[] = [
  ["PBI", /^PBI-(\d+)(?::(refinement|plan|build|design|estimate))?$/i],
  ["TASK", new RegExp(`^TASK-(${ITEM_ID})(?::(plan|build))?$`, "i")],
  ["RUN", /^RUN-(\d+)$/i],
  ["FX", /^FX-(\d+)$/i],
  ["ATT", /^ATT-(\d+)$/i],
  ["FACT", /^(?:([A-Za-z0-9][A-Za-z0-9._-]*)\/)?FACT-(\d+)$/i],
  ["CASE", /^(?:([A-Za-z0-9][A-Za-z0-9._-]*)\/)?CASE-(\d+)$/i],
  ["DRAFT", /^DRAFT-(\d+)$/i],
  ["TC", /^TC-(\d+)$/i],
  ["RESULT", /^RESULT-(\d+)$/i],
  ["TASK", new RegExp(`^(${ITEM_ID})$`, "i")],
];

// The one place a reference string is classified; null when it is none of the families.
export function parseRef(ref: string): ParsedRef | null {
  const text = ref.trim();
  const matched = RULES.map(([family, pattern]) => ({ family, match: pattern.exec(text) })).find((rule) => rule.match !== null);

  return matched?.match ? refOf(matched.family, matched.match) : null;
}

// A fact's number is its id within the project (FACT-12 and FACT-012 are one fact).
function factRefOf(match: RegExpExecArray): ParsedRef {
  const [, project, digits] = match;

  return project ? { family: "FACT", id: String(Number(digits)), project } : { family: "FACT", id: String(Number(digits)) };
}

// A case's number is its id within the repo (CASE-14 and CASE-014 are one case).
function caseRefOf(match: RegExpExecArray): ParsedRef {
  const [, repo, digits] = match;

  return repo ? { family: "CASE", id: String(Number(digits)), repo } : { family: "CASE", id: String(Number(digits)) };
}

function refOf(family: RefFamily, match: RegExpExecArray): ParsedRef {
  if (family === "FACT") {
    return factRefOf(match);
  }

  if (family === "CASE") {
    return caseRefOf(match);
  }

  const [, id, version] = match;

  return version ? { family, id: id.toUpperCase(), version: version.toLowerCase() } : { family, id: id.toUpperCase() };
}
