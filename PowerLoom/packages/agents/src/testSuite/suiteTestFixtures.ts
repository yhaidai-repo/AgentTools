import { parseTestCaseFile } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { TestReport } from "../autotest/models/TestReport";
import { emptySuiteState } from "./emptySuiteState";
import type { SuiteRunState } from "./models/SuiteRunState";
import { regressionBatch } from "./regressionBatch";
import { suiteScopeOf } from "./taskSuite";

type ItemRow = typeof localItem.$inferSelect;

export const NOTE_PATH = "test-cases/AgentTools/autotest.md";

// A feature note as the API writes it: CASE-001 Active (with a result), CASE-002 Draft, CASE-003 Retired, CASE-004 Active.
export const NOTE = [
  "---", "title: Test cases – AgentTools · autotest", "type: register", "repo: AgentTools", "feature: autotest", "feature_notes: [\"adoa/autotest/note.md\"]", "---",
  "# Test cases – AgentTools · autotest", "",
  "### CASE-001 Open the list", "> **Active** · agent · Created: 2026-12-03", "- Criterion: The list opens", "- Source: [[feature-note]] § List", "- Data: none", "- Steps:", "  1. Open Reviews", "  2. Click Test cases", "- Expected: the list shows", "- Last result: pass · 2026-12-04 · build 1.2 · RUN-9120", "",
  "### CASE-002 Draft case", "> **Draft** · agent · Created: 2026-12-03", "- Criterion: A draft", "- Source: PBI-1 AC 1", "- Data: none", "- Steps:", "  1. Do it", "- Expected: it works", "- Last result: none", "",
  "### CASE-003 Retired case", "> **Retired** · agent · Created: 2026-12-03 · retired (2026-12-06)", "- Retired: gone", "- Criterion: x", "- Source: y", "- Data: none", "- Steps:", "  1. a", "- Expected: b", "- Last result: none", "",
  "### CASE-004 Filter by status", "> **Active** · hand · Created: 2026-12-03", "- Criterion: The filter narrows", "- Source: PBI-2 AC 1", "- Data: demo vault", "- Steps:", "  1. Open Test cases", "- Expected: only Active rows", "- Last result: none", "",
].join("\n");

export const KEYS = [{ repo: "AgentTools-flow", key: "AgentTools" }];

export function taskWith(body: string | null, data: object = {}): ItemRow {
  return { id: "TT-001", kind: "test", title: "Test the suite", body, vault: "personal", pbiId: null, data } as unknown as ItemRow;
}

export function blockOf(input: object): string {
  return `Replay it.\n\n\x60\x60\x60test-suite\n${JSON.stringify({ repo: "AgentTools-flow", features: [], notes: [], build: "", ...input }, null, 2)}\n\x60\x60\x60`;
}

// A run that has read the suite: the task's scope, the keys and the note above.
export function stateOf(task: ItemRow, runRepos: string[] = ["AgentTools-flow"], previous: SuiteRunState["previous"] = null, maxBatch = 12): SuiteRunState {
  const scope = suiteScopeOf(task, runRepos);
  const files = [parseTestCaseFile(NOTE, NOTE_PATH)];

  return { ...emptySuiteState(), loaded: true, scope, keys: KEYS, files, notesFound: [], previous, batch: regressionBatch(scope.mode === "regression" ? files : [], scope, previous, maxBatch) };
}

export function reportOf(overrides: Partial<TestReport> = {}): TestReport {
  return { goal: "g", status: "complete", summary: "s", analysis: [], cases: [], services: [], results: [], adoEdits: [], nextReason: "n", ...overrides };
}
