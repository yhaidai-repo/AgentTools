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

function refOf(family: RefFamily, match: RegExpExecArray): ParsedRef {
  const [, id, version] = match;

  return version ? { family, id: id.toUpperCase(), version: version.toLowerCase() } : { family, id: id.toUpperCase() };
}
