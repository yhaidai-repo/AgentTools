import type { CodeRule } from "../models/CodeRule";
import type { CodeRuleKind } from "../models/CodeRuleKind";
import type { CodeRuleRecordStart } from "../models/CodeRuleRecordStart";
import type { CodeRuleLine } from "../models/CodeRuleLine";
import type { CodeRuleScope } from "../models/CodeRuleScope";
import { parseCodeRuleExample } from "./codeRuleExample";
import { scanLines } from "./codeRuleLines";

const RULES_FOLDER = "code-rules";
const GLOBAL_FILE = "global";
export const GENERAL_CATEGORY = "General";
export const GLOBAL_CODE_RULES_PATH = `${RULES_FOLDER}/${GLOBAL_FILE}.md`;

const RECORD_HEADING = /^### (\[RESOLVED\] )?((RV|GR)-(\d+))\b[ \t]*(.*)$/;
const SECTION_HEADING = /^## (.+?)\s*$/;
const ANY_HEADING = /^###? \S/;
const STATUS_LINE = /^> \*\*(\w+)\*\*(?: · (decision|lesson))?/m;
const APPLIES_TO_LINE = /^- Applies to:[ \t]*(.*)$/m;
const ACTIVE = "active";

// The code rules of a vault (user decisions 2026-10-16 and 2026-11-14): notes in the vault's `code-rules` folder, one per
// repo (`RV-nnn` rules) and `global.md` for every repo of the vault (`GR-nnn`). Better Review reads them at the start of
// every review and appends what a run learned; the user edits or retires a rule in the note (`[RESOLVED]` in the
// heading, or a status other than Active). A repo named like the global note keeps its own file under another name.
export function codeRulesPath(repoName: string): string {
  const name = repoName.replaceAll(/[^A-Za-z0-9._-]+/g, "-");

  return `${RULES_FOLDER}/${name.toLowerCase() === GLOBAL_FILE ? `repo-${name}` : name}.md`;
}

// The rules of a note. `scope` is the note's own (repo for a repo's note, global for the global one); without it a rule's scope
// follows its id (`GR-` global).
export function parseCodeRules(noteText: string, scope: CodeRuleScope | null = null): CodeRule[] {
  const lines = scanLines(noteText).filter((line) => !line.fenced);
  const boundaries = lines.filter((line) => ANY_HEADING.test(line.text)).map((line) => line.start);

  return recordStarts(lines).map((record) => {
    const end = boundaries.find((boundary) => boundary > record.start) ?? noteText.length;

    return ruleOf(record, noteText.slice(record.start, end).trim(), scope);
  });
}

export function scopeOfId(id: string): CodeRuleScope {
  return id.startsWith("GR-") ? "global" : "repo";
}

function recordStarts(lines: CodeRuleLine[]): CodeRuleRecordStart[] {
  let category = GENERAL_CATEGORY;
  const starts: CodeRuleRecordStart[] = [];

  for (const line of lines) {
    category = SECTION_HEADING.exec(line.text)?.[1] ?? category;

    const heading = RECORD_HEADING.exec(line.text);

    if (heading) {
      starts.push({ heading, start: line.start, category });
    }
  }

  return starts;
}

function ruleOf({ heading, category }: CodeRuleRecordStart, text: string, scope: CodeRuleScope | null): CodeRule {
  const status = STATUS_LINE.exec(text);

  return {
    id: heading[2],
    title: heading[5].trim(),
    category,
    scope: scope ?? scopeOfId(heading[2]),
    kind: (status?.[2] as CodeRuleKind | undefined) ?? null,
    appliesTo: APPLIES_TO_LINE.exec(text)?.[1]?.trim() ?? "",
    active: heading[1] === undefined && (status?.[1]?.toLowerCase() ?? ACTIVE) === ACTIVE,
    example: parseCodeRuleExample(text),
    text,
  };
}
