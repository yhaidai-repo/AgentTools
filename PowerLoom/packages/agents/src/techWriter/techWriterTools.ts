import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { formatIssue, hasFrontmatter, lintChange, readLintRules, readVaultIndex, readVaultNote, type LintIssue } from "@powerloom/vault";
import { z } from "zod";
import { createFindingTools } from "../findingTools";
import type { NoteEdit } from "./models/NoteEdit";
import type { TechWriterDraft } from "./models/TechWriterDraft";
import { normalizeNotePath, notePathProblem } from "./notePaths";

// Pipeline tools of the tech-writer. They only fill the draft; nothing is written until the run succeeds.
// Without a vault root no note is linted. `mergedDraft` is the draft a successful run deletes.
export function createTechWriterTools(draft: TechWriterDraft, vaultRoot: string | null, mergedDraft: string | null = null): ToolDefinition<any>[] {
  return [writeNoteTool(draft, vaultRoot, mergedDraft), ...createFindingTools(draft.findings)];
}

function writeNoteTool(draft: TechWriterDraft, vaultRoot: string | null, mergedDraft: string | null) {
  return defineTool({
    name: "write_note",
    annotations: { readOnly: false },
    description: "Write one whole note of the docs vault (frontmatter included): a changed target note or a new note in the target folder. A second call for the same path replaces the first. Applied when the run succeeds.",
    input: {
      path: z.string().min(1).describe("Relative to the vault root, e.g. shop/orders/order-returns.md"),
      content: z.string().min(1).describe("The complete note"),
      takesDraftPlace: z.boolean().default(false).describe("True for the note the draft's facts went to: before the draft is deleted, the app points every link to the draft at this note"),
    },
    handler: async (input) => {
      const problem = notePathProblem(input.path) ?? (hasFrontmatter(input.content) ? null : "a note opens with its frontmatter (see the vault rules)");

      if (problem) {
        return { text: `Not saved: ${problem}`, isError: true };
      }

      const path = normalizeNotePath(input.path);
      const issues = vaultRoot ? await lintWrittenNote(vaultRoot, draft, mergedDraft, { path, content: input.content }) : [];

      if (issues.some((issue) => issue.severity === "error")) {
        return { text: refusal(issues), isError: true };
      }

      draft.edits = [...draft.edits.filter((edit) => edit.path !== path), { path, content: input.content }];
      draft.home = input.takesDraftPlace ? path : draft.home;

      return { text: [`${path} noted (${draft.edits.length} note(s) in this run).`, ...warningList(issues)].join("\n") };
    },
    replayOnResume: true,
  });
}

// The vault as it will be once the run's notes are applied: the staged ones are in it and the merged draft is gone, so
// notes of one run may link each other and a note may take the draft's name. Only what this write adds to the note on
// disk counts.
async function lintWrittenNote(vaultRoot: string, draft: TechWriterDraft, mergedDraft: string | null, written: NoteEdit): Promise<LintIssue[]> {
  const [rules, disk, previous] = await Promise.all([readLintRules(vaultRoot), readVaultIndex(vaultRoot), readVaultNote(vaultRoot, written.path)]);
  const kept = mergedDraft ? disk.withoutNote(mergedDraft) : disk;
  const index = draft.edits.reduce((staged, edit) => staged.withNote(edit.path, edit.content), kept);

  return [...rules.problems.flatMap((file) => file.issues), ...lintChange({ ...written, previous, rules, index })];
}

function refusal(issues: LintIssue[]): string {
  return [
    "Not saved: the note breaks the vault rules. Fix these and write it again (a note it links to must exist or be written first):",
    ...issues.map((issue) => `- ${formatIssue(issue)}`),
  ].join("\n");
}

function warningList(issues: LintIssue[]): string[] {
  return issues.length === 0 ? [] : ["Warnings:", ...issues.map((issue) => `- ${formatIssue(issue)}`)];
}
