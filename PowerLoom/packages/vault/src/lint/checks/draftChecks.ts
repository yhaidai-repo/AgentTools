import type { CheckedNote } from "../../models/CheckedNote";
import type { LintIssue } from "../../models/LintIssue";
import { errorIssue } from "../lintIssues";
import { noteLinks } from "../noteLinks";
import { isDraftPath } from "../notePlaces";

const TARGET_KEY = "target";

export function draftChecks(note: CheckedNote): LintIssue[] {
  const keys = note.rules.draftKeys;

  if (!keys || !isDraftPath(note.path)) {
    return [];
  }

  const missing = keys.filter((key) => !note.fields?.get(key)?.values.length);

  return [...missing.map((key) => errorIssue("draft-field-required", `draft frontmatter \`${key}\` is required`, 1)), ...missingTargets(note)];
}

// `target` is `"[[note]]"`, or a note's or folder's path as plain text.
function missingTargets(note: CheckedNote): LintIssue[] {
  const field = note.fields?.get(TARGET_KEY);
  const targets = (field?.values ?? []).flatMap((value) => targetNames(note.path, value));
  const missing = targets.filter((target) => note.index.resolve(target) === null && !note.index.hasFolder(target));

  return missing.map((target) => errorIssue("draft-target-missing", `draft target "${target}" is no existing note or folder`, field!.line));
}

function targetNames(path: string, value: string): string[] {
  const links = noteLinks(path, value).map((link) => link.target);

  return links.length > 0 ? links : [value];
}
