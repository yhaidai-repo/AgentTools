import { createHash } from "node:crypto";
import type { CodeRuleScope } from "@powerloom/core";
import type { AgentDeps } from "../models/AgentDeps";
import type { AppendCodeRulesBody } from "./models/AppendCodeRulesBody";
import type { BetterReviewRun } from "./models/BetterReviewRun";
import type { CodeRuleDraft } from "./models/CodeRuleDraft";
import type { SavedCodeRules } from "./models/SavedCodeRules";
import { postCodeRules } from "./postCodeRules";

const SCOPES: CodeRuleScope[] = ["global", "repo"];

// The rules a run drafted are added to the vault's code rules notes through PowerLoom's API (`code-rules/<repo>.md`, a global rule to
// `code-rules/global.md`): the API numbers them under the note's lock and adds a source to the rule a draft repeats. A draft carries an
// identity (a hash of the task and the rule), so a retried commit adds nothing twice. Where the API writes nothing (a vault that isn't
// mounted, a busy note) the rules stay in the review's details only, and the review page says so.
export async function saveRules(deps: AgentDeps, run: BetterReviewRun, runId: number, taskId: string, fetcher: typeof fetch = fetch): Promise<SavedCodeRules> {
  const drafts = run.draft.rules;
  const saved: SavedCodeRules = { ids: drafts.map(() => null), saved: true, problem: null };

  for (const scope of SCOPES) {
    await saveScope(deps, run, { runId, taskId, scope, fetcher }, saved);
  }

  return saved;
}

async function saveScope(deps: AgentDeps, run: BetterReviewRun, request: { runId: number; taskId: string; scope: CodeRuleScope; fetcher: typeof fetch }, saved: SavedCodeRules): Promise<void> {
  const entries = run.draft.rules.map((rule, index) => ({ rule, index })).filter((entry) => entry.rule.scope === request.scope);

  if (entries.length === 0) {
    return;
  }

  const body: AppendCodeRulesBody = { scope: request.scope, repo: request.scope === "repo" ? run.context!.repo.name : null, rules: entries.map((entry) => ruleBody(entry.rule, request)) };
  const answer = await postCodeRules(deps.powerloomUrl, deps.docsVaultName, body, request.fetcher);

  if (!answer.ok) {
    saved.saved = false;
    saved.problem = answer.reason;

    return;
  }

  entries.forEach((entry, position) => {
    saved.ids[entry.index] = answer.ids[position] ?? null;
  });
}

function ruleBody(rule: CodeRuleDraft, request: { runId: number; taskId: string }): AppendCodeRulesBody["rules"][number] {
  return {
    kind: rule.kind,
    rule: rule.rule,
    appliesTo: rule.appliesTo,
    reason: rule.reason,
    category: rule.category,
    categoryReason: rule.categoryReason,
    example: rule.example,
    source: `${rule.source} (RUN-${request.runId})`,
    sourceText: rule.sourceText,
    identity: createHash("sha256").update(JSON.stringify([request.taskId, rule])).digest("hex"),
  };
}
