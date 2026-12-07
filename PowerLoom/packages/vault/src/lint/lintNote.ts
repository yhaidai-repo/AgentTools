import type { CheckedNote } from "../models/CheckedNote";
import type { LintInput } from "../models/LintInput";
import type { LintIssue } from "../models/LintIssue";
import { draftChecks } from "./checks/draftChecks";
import { frontmatterChecks } from "./checks/frontmatterChecks";
import { duplicateNameChecks, linkChecks } from "./checks/linkChecks";
import { proseChecks } from "./checks/proseChecks";
import { relationChecks } from "./checks/relationChecks";
import { distinctIssues } from "./lintIssues";
import { normalizedContent } from "./noteContent";
import { readNoteFields } from "./noteFields";
import { isLintedPath } from "./notePlaces";

const CHECKS = [frontmatterChecks, draftChecks, linkChecks, duplicateNameChecks, proseChecks, relationChecks];

// Every violation of one note's content, old or new; the vault's missing rules are in `rules.problems`, not here.
export function lintNote(input: LintInput): LintIssue[] {
  if (!isLintedPath(input.path)) {
    return [];
  }

  const note = checkedNote(input);

  return distinctIssues(CHECKS.flatMap((check) => check(note)));
}

// The index gets the content under check, so links to the note itself and to a note not saved yet resolve.
function checkedNote(input: LintInput): CheckedNote {
  const content = normalizedContent(input.content);

  return { ...input, content, fields: readNoteFields(content), index: input.index.withNote(input.path, content) };
}
