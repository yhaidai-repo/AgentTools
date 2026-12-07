import type { CheckedNote } from "../../models/CheckedNote";
import type { LintIssue } from "../../models/LintIssue";
import type { WikiLink } from "../../models/WikiLink";
import { linkKey } from "../../review/wikiLinks";
import { hasHeading } from "../hasHeading";
import { errorIssue } from "../lintIssues";
import { noteLinks } from "../noteLinks";
import { noteName } from "../notePlaces";

export function linkChecks(note: CheckedNote): LintIssue[] {
  return noteLinks(note.path, note.content).flatMap((link) => brokenLink(note, link));
}

// Links name notes by file name alone, so a second note of a name makes them ambiguous.
export function duplicateNameChecks(note: CheckedNote): LintIssue[] {
  const name = noteName(note.path);
  const others = note.index.notesNamed(name).filter((path) => linkKey(path) !== linkKey(note.path));

  return others.length === 0 ? [] : [errorIssue("name-duplicate", `a note named "${name}" already exists: ${others.join(", ")}`)];
}

function brokenLink(note: CheckedNote, link: WikiLink): LintIssue[] {
  const file = note.index.resolve(link.target);

  if (file === null) {
    return note.index.hasFolder(link.target) ? [] : [errorIssue("link-broken", `[[${link.target}]] names no note or folder`, link.line)];
  }

  if (!link.heading || !file.endsWith(".md") || hasHeading(note.index.content(file) ?? "", link.heading)) {
    return [];
  }

  return [errorIssue("link-broken", `[[${link.target}#${link.heading}]] names no heading of that note`, link.line)];
}
