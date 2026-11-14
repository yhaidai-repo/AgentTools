import { ITEM_TEXT_LIMITS, findingTextProblems, type ProjectRegisterRecord } from "@powerloom/core";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import type { FactDecision } from "./models/FactDecision";
import type { FactRef } from "./models/FactRef";
import type { ReviewLimits } from "./models/ReviewLimits";
import type { StaleFinding } from "./models/StaleFinding";
import type { ToolText } from "./models/ToolText";
import type { VaultReviewDraft } from "./models/VaultReviewDraft";
import type { ReviewScope } from "./ReviewScope";

// The finding's first sentence is "<id> no longer holds: <reason>", so the reason leaves room for it.
const REASON_MAX = ITEM_TEXT_LIMITS.finding - 60;
// PowerLoom adds the fact's own reference to the evidence.
const EVIDENCE_MAX = ITEM_TEXT_LIMITS.evidenceEntries - 1;

const factInput = {
  vault: z.string().min(1).describe("Vault folder name, one of the run's vaults"),
  path: z.string().min(1).describe("The facts register note, relative to the vault root, as list_due_facts shows it"),
  id: z.string().min(1).describe("The fact id, e.g. FACT-004"),
};
const oneLine = (value: string) => !/[\r\n]/.test(value);

type StaleInput = FactRef & { reason: string; impact: string; suggested_action: string; evidence: string[] };

// The vault review's fact check (AF stage 2): only facts past their re-check date are offered. A fact that holds is re-dated, one
// that no longer holds becomes Stale with a finding, one that could not be checked is left as it is. The tools only fill the
// draft; PowerLoom's API writes the register, the finding and the decision when the run succeeds. A second call for the same fact
// replaces the first.
export function createVaultReviewFactTools(scope: ReviewScope, draft: VaultReviewDraft, limits: ReviewLimits): ToolDefinition<any>[] {
  return [listDueFactsTool(scope), factHoldsTool(scope, draft, limits), factStaleTool(scope, draft, limits), factUncheckedTool(scope, draft, limits)];
}

function listDueFactsTool(scope: ReviewScope) {
  return defineTool({
    name: "list_due_facts",
    description: "The facts whose re-check date has passed, most overdue first, at most this run's cap: id, claim, where it was checked, the date it was due. Facts not yet due are never listed or checked.",
    input: { vault: factInput.vault },
    annotations: { readOnly: true },
    handler: async (input) => {
      if (!scope.hasVault(input.vault)) {
        return unknownVault(scope, input.vault);
      }

      const { facts, totalDue } = await scope.dueFacts(input.vault);
      const later = totalDue - facts.length;

      return { text: [...facts.map(dueLine), later > 0 ? `${later} more due: they wait for the next run.` : ""].filter(Boolean).join("\n") || "No fact is due." };
    },
  });
}

function dueLine(fact: ProjectRegisterRecord): string {
  return `- ${fact.path} ${fact.id}: ${fact.title} · checked in: ${fact.checkedIn ?? "(none)"} · due ${fact.recheckAfter ?? "(no date)"}`;
}

function factHoldsTool(scope: ReviewScope, draft: VaultReviewDraft, limits: ReviewLimits) {
  return defineTool({
    name: "fact_holds",
    description: "A due fact still holds: you checked its claim against where it says it was checked (or, without that line, the vault's notes and the code). PowerLoom gives it a new re-check date from the vault's period.",
    input: { ...factInput, checked: z.string().min(1).refine(oneLine, "one line").describe("What you checked and where, in one line") },
    annotations: { readOnly: false },
    handler: async (input) => stage(scope, draft, limits, input, (fact) => holdsDecision(input, fact)),
    replayOnResume: true,
  });
}

function factStaleTool(scope: ReviewScope, draft: VaultReviewDraft, limits: ReviewLimits) {
  return defineTool({
    name: "fact_stale",
    description: "A due fact no longer holds: the source or the code says otherwise. PowerLoom marks it Stale with your reason and, in the same call, raises a finding (Finding, Impact, Suggested action, Evidence) that asks the user to fix or retire it. You never edit or retire the fact yourself.",
    input: {
      ...factInput,
      reason: z.string().min(1).max(REASON_MAX).refine(oneLine, "one line").describe("Why it no longer holds, in one line, with what the source or code says now; written into the fact and the finding"),
      impact: z.string().min(1).describe(`Impact: what goes wrong if agents keep trusting it, 1-2 sentences, at most ${ITEM_TEXT_LIMITS.impact} characters`),
      suggested_action: z.string().min(1).describe(`Suggested action: what the user should do (correct the claim, retire the fact), 1-2 sentences, at most ${ITEM_TEXT_LIMITS.action} characters`),
      evidence: z.array(z.string().min(1)).max(EVIDENCE_MAX).default([]).describe(`References that back it (a code path with symbol, a docs note path, RUN-<id>), at most ${EVIDENCE_MAX}, ${ITEM_TEXT_LIMITS.evidenceEntry} characters each; the fact's own reference is added`),
    },
    annotations: { readOnly: false },
    handler: async (input) => stage(scope, draft, limits, input, (fact) => staleDecision(input, fact), staleProblem),
    replayOnResume: true,
  });
}

function factUncheckedTool(scope: ReviewScope, draft: VaultReviewDraft, limits: ReviewLimits) {
  return defineTool({
    name: "fact_unchecked",
    description: "You could not check a due fact (its source is not readable to you, the code is not available): nothing changes and it is not offered again for a while. Never re-date a fact you did not check.",
    input: { ...factInput, reasons: z.string().min(1).refine(oneLine, "one line").describe("What stopped the check, in one line") },
    annotations: { readOnly: false },
    handler: async (input) => stage(scope, draft, limits, input, (fact) => uncheckedDecision(input, fact)),
    replayOnResume: true,
  });
}

function holdsDecision(input: FactRef & { checked: string }, fact: ProjectRegisterRecord): FactDecision {
  return { ...factOf(input, fact), action: "holds", reasons: input.checked, finding: null };
}

function staleDecision(input: StaleInput, fact: ProjectRegisterRecord): FactDecision {
  return { ...factOf(input, fact), action: "stale", reasons: input.reason, finding: { impact: input.impact, suggestedAction: input.suggested_action, evidence: input.evidence } };
}

function uncheckedDecision(input: FactRef & { reasons: string }, fact: ProjectRegisterRecord): FactDecision {
  return { ...factOf(input, fact), action: "unchecked", reasons: input.reasons, finding: null };
}

function factOf(input: FactRef, fact: ProjectRegisterRecord) {
  return { vault: input.vault, path: input.path, id: input.id, claim: fact.title };
}

// The finding PowerLoom raises must fit the short template; the same check it makes, so the agent shortens now and not at the commit.
function staleProblem(decision: FactDecision): string | null {
  const finding = decision.finding as StaleFinding;
  const problems = findingTextProblems({ text: `${decision.id} no longer holds: ${decision.reasons}`, impact: finding.impact, action: finding.suggestedAction, options: [], evidence: [`${decision.path}#${decision.id}`, ...finding.evidence] });

  return problems.length > 0 ? `shorten and call again:\n- ${problems.join("\n- ")}` : null;
}

async function stage(scope: ReviewScope, draft: VaultReviewDraft, limits: ReviewLimits, input: FactRef, build: (fact: ProjectRegisterRecord) => FactDecision, check: (decision: FactDecision) => string | null = () => null): Promise<ToolText> {
  if (!scope.hasVault(input.vault)) {
    return unknownVault(scope, input.vault);
  }

  const fact = (await scope.dueFacts(input.vault)).facts.find((candidate) => candidate.path === input.path && candidate.id === input.id);

  if (!fact) {
    return { text: `Not noted: ${input.path} has no due fact ${input.id}; list_due_facts shows them.`, isError: true };
  }

  const decision = build(fact);
  const problem = capProblem(draft, limits, decision) ?? check(decision);

  if (problem) {
    return { text: `Not noted: ${problem}`, isError: true };
  }

  draft.facts = [...draft.facts.filter((other) => !isSameFact(other, decision)), decision];

  return { text: `${decision.action} ${input.path} ${input.id} noted (${draft.facts.length} of ${limits.maxFactsPerRun} facts).` };
}

function capProblem(draft: VaultReviewDraft, limits: ReviewLimits, decision: FactDecision): string | null {
  const isNew = !draft.facts.some((other) => isSameFact(other, decision));

  return isNew && draft.facts.length >= limits.maxFactsPerRun ? `this run's cap of ${limits.maxFactsPerRun} facts is reached; write the summary, the next run goes on.` : null;
}

function unknownVault(scope: ReviewScope, vault: string): ToolText {
  return { text: `Unknown vault "${vault}"; this run reviews: ${scope.vaults.join(", ")}.`, isError: true };
}

function isSameFact(a: FactDecision, b: FactDecision): boolean {
  return a.vault === b.vault && a.path === b.path && a.id === b.id;
}
