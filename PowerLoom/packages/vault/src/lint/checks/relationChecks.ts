import type { CheckedNote } from "../../models/CheckedNote";
import type { LintIssue } from "../../models/LintIssue";
import { linkKey } from "../../review/wikiLinks";
import { warningIssue } from "../lintIssues";
import { normalizedContent } from "../noteContent";
import { readNoteFields } from "../noteFields";
import { noteLinks } from "../noteLinks";
import { hubPathOf, isHubPath, noteName } from "../notePlaces";

export function relationChecks(note: CheckedNote): LintIssue[] {
  return [...missingHubLink(note), ...oneWaySupersedes(note)];
}

function missingHubLink(note: CheckedNote): LintIssue[] {
  const expected = isHubPath(note.path) ? null : hubPathOf(note.path);
  const hub = expected ? note.index.resolve(expected) : null;

  if (!hub || linksToNote(note, hub, note.index.content(hub) ?? "")) {
    return [];
  }

  return [warningIssue("hub-link-missing", `the feature's hub [[${noteName(hub)}]] does not link this note`)];
}

function oneWaySupersedes(note: CheckedNote): LintIssue[] {
  const field = note.fields?.get("supersedes");
  const superseded = (field?.values ?? []).flatMap((value) => noteLinks(note.path, value));

  return superseded
    .filter((link) => !isAnsweredBy(note, link.target))
    .map((link) => warningIssue("supersede-one-way", `[[${link.target}]] has no \`superseded_by\` naming this note`, field!.line));
}

// A missing note is left to link-broken.
function isAnsweredBy(note: CheckedNote, target: string): boolean {
  const old = note.index.resolve(target);

  if (!old) {
    return true;
  }

  const answer = readNoteFields(normalizedContent(note.index.content(old) ?? ""))?.get("superseded_by")?.values ?? [];

  return linksToNote(note, old, answer.join("\n"));
}

// Whether `content`, taken from the file `from`, has a link to the note under check.
function linksToNote(note: CheckedNote, from: string, content: string): boolean {
  return noteLinks(from, content).some((link) => linkKey(note.index.resolve(link.target) ?? "") === linkKey(note.path));
}
