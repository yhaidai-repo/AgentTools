import type { CheckedNote } from "../../models/CheckedNote";
import type { FieldRule } from "../../models/FieldRule";
import type { LintIssue } from "../../models/LintIssue";
import type { NoteField } from "../../models/NoteField";
import { errorIssue } from "../lintIssues";
import { isDraftPath, isHubPath, isRootFile } from "../notePlaces";

// The two fields whose value `draft` is allowed only in draft/.
const DRAFT_MARKED_KEYS = ["type", "status"];

// The schema of every note outside draft/ and the vault's root files.
export function frontmatterChecks(note: CheckedNote): LintIssue[] {
  if (isDraftPath(note.path) || isRootFile(note.path)) {
    return [];
  }

  return [...draftMarksOutsideDraft(note), ...schemaIssues(note)];
}

function draftMarksOutsideDraft(note: CheckedNote): LintIssue[] {
  const marked = DRAFT_MARKED_KEYS.filter((key) => note.fields?.get(key)?.values.includes("draft"));

  return marked.map((key) => errorIssue("draft-type-outside-draft", `\`${key}: draft\` is allowed only in draft/`, note.fields!.get(key)!.line));
}

function schemaIssues(note: CheckedNote): LintIssue[] {
  const rules = note.rules.fields;

  if (!rules) {
    return [];
  }

  if (!note.fields) {
    return [errorIssue("frontmatter-missing", "the note has no frontmatter", 1)];
  }

  return rules.flatMap((rule) => [...missingField(note, rule), ...valuesOutsideEnum(rule, note.fields!.get(rule.key))]);
}

function missingField(note: CheckedNote, rule: FieldRule): LintIssue[] {
  if (!isRequired(note, rule) || note.fields!.get(rule.key)?.values.length) {
    return [];
  }

  return [errorIssue("field-required", `frontmatter \`${rule.key}\` is required`, 1)];
}

function isRequired(note: CheckedNote, rule: FieldRule): boolean {
  if (rule.requirement !== "hubAndPlan") {
    return rule.requirement === "always";
  }

  return isHubPath(note.path) || note.fields!.get("type")?.values[0] === "plan";
}

function valuesOutsideEnum(rule: FieldRule, field: NoteField | undefined): LintIssue[] {
  if (!rule.allowed || !field) {
    return [];
  }

  const outside = field.values.filter((value) => !rule.allowed!.includes(value) && !isReportedAsDraftMark(rule.key, value));

  return outside.map((value) => errorIssue("field-enum", `frontmatter \`${rule.key}: ${value}\` is not one of ${rule.allowed!.join(", ")}`, field.line));
}

function isReportedAsDraftMark(key: string, value: string): boolean {
  return value === "draft" && DRAFT_MARKED_KEYS.includes(key);
}
