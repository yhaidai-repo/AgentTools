import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import type { ActionContext } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../../agentDefaults";
import type { FlowWorkers } from "../../flowWorkers/FlowWorkers";
import { COORDINATOR_REVIEWS_INTEGRATION, createCoordinatorReviewTools, REVIEW_ANSWER_COMMENT_TOOL, REVIEW_FIX_TOOL, REVIEW_READ_TOOL } from "./coordinatorReviewTools";
import type { CoordinatorReviewSources } from "./models/CoordinatorReviewSources";

const COORDINATOR = AGENT_DEFAULTS.find((agent) => agent.id === "coordinator")!;
const PLANNING = AGENT_DEFAULTS.find((agent) => agent.id === "planning")!;
const WHY = "The comment is right and small.";

interface Calls {
  answered: { commentId: string; answer: string | null }[];
  fixes: { vault: string; prId: number; runId: number | undefined }[];
  asked: { workerId: string; message: string }[];
  decisions: { what: string; why: string; assumption: boolean }[];
}

// A database that answers the scope reads: `inScope` are the pull requests found of the execution's PBI or work branch (a query for another one finds
// none), `commentPr` the comment's pull request.
function scopeDb(inScope: number[], commentPr: Record<string, number>): PowerLoomDb {
  const select = (fields: Record<string, unknown>) => ({
    from: () => ({
      where: async () => ("prId" in fields ? Object.values(commentPr).slice(0, 1).map((prId) => ({ prId })) : inScope.map((id) => ({ id }))),
    }),
  });

  return { select } as unknown as PowerLoomDb;
}

function sourcesOf(options: { inScope?: number[]; commentPr?: Record<string, number>; entry?: boolean; pbiId?: number | null; fixAgent?: string | null; refusal?: string | null; fixFails?: string } = {}) {
  const calls: Calls = { answered: [], fixes: [], asked: [], decisions: [] };
  const powerloom = {
    answerReviewComment: async (commentId: string, answer: string | null) => {
      calls.answered.push({ commentId, answer });

      return { ok: true, value: { prId: 12, answered: true } };
    },
    createReviewFixTask: async (vault: string, prId: number, runId?: number) => {
      calls.fixes.push({ vault, prId, runId });

      return options.fixFails ? { ok: false, error: options.fixFails } : { ok: true, value: { taskId: "XT-12-009", pbiId: 12, branch: "feature/x", comments: ["RC-12-001"], workItems: [], skipped: [], leftOut: [], message: "XT-12-009 created on PBI-12 with 1 comment(s), branch feature/x." } };
    },
  };
  const flowWorkers = options.entry === false ? null : { isCoordinator: true, callRefusalOf: async (workerId: string, message: string) => { calls.asked.push({ workerId, message }); return options.refusal ?? null; } };
  const fetcher = (async (request: Request) => {
    const body = await request.json() as { outputs: { payload: Calls["decisions"][number] }[] };

    calls.decisions.push(body.outputs[0].payload);

    return Response.json({ replayed: false, results: [null], lines: [] });
  }) as unknown as typeof fetch;
  const sources: CoordinatorReviewSources = {
    db: scopeDb(options.inScope ?? [12], options.commentPr ?? { "RC-12-001": 12 }),
    task: { pbiId: options.pbiId === undefined ? 12 : options.pbiId, vault: "docs" },
    actionContext: { powerloom } as unknown as ActionContext,
    records: { powerloomUrl: "http://powerloom.test", runId: 7, fetcher },
    flowWorkers: flowWorkers as unknown as FlowWorkers | null,
    fixAgentId: async () => (options.fixAgent === undefined ? "implementation" : options.fixAgent),
  };

  return { calls, tools: createCoordinatorReviewTools(COORDINATOR, () => sources) };
}

function toolNamed(tools: ToolDefinition<any>[], name: string): ToolDefinition<any> {
  return tools.find((tool) => tool.name === name)!;
}

describe("the Coordinator's review tools", () => {
  it("exist for an agent whose Config grants them, the shipped Coordinator among them, and for no other, building nothing before a call", () => {
    let built = 0;
    const sources = () => { built += 1; return sourcesOf().tools as never; };
    const without: AgentDefinition = { ...PLANNING, capabilities: { ...PLANNING.capabilities, integrations: { ...PLANNING.capabilities.integrations, [COORDINATOR_REVIEWS_INTEGRATION]: false } } };

    assert.equal(COORDINATOR.capabilities.integrations[COORDINATOR_REVIEWS_INTEGRATION], true);
    assert.deepEqual(sourcesOf().tools.map((tool) => tool.name), [REVIEW_READ_TOOL, REVIEW_ANSWER_COMMENT_TOOL, REVIEW_FIX_TOOL]);
    assert.deepEqual(createCoordinatorReviewTools(without, sources as never), []);
    assert.equal(built, 0);
  });

  it("read a review in scope, and refuse one that is not of the execution's PBI or work branch, reading nothing", async () => {
    const outOfScope = await toolNamed(sourcesOf({ inScope: [] }).tools, REVIEW_READ_TOOL).handler({ prId: 99 });
    const inScope = await toolNamed(sourcesOf({ inScope: [12] }).tools, REVIEW_READ_TOOL).handler({ prId: 12 });

    assert.equal(outOfScope.isError, true);
    assert.match(outOfScope.text, /Pull request 99 is no review of this flow execution's PBI or work branch/);
    assert.match(inScope.text, /review\.get needs the runs' usage records/);
  });

  it("refuse in a run that is not the Coordinator of an execution, and in one without a PBI", async () => {
    const notEntry = await toolNamed(sourcesOf({ entry: false }).tools, REVIEW_READ_TOOL).handler({ prId: 12 });
    const noPbi = await toolNamed(sourcesOf({ pbiId: null }).tools, REVIEW_READ_TOOL).handler({ prId: 12 });

    assert.match(notEntry.text, /only in the run of a flow's Coordinator/);
    assert.match(noPbi.text, /has no PBI, so no review belongs to it/);
  });

  it("answer a comment of a review in scope in PowerLoom only, and keep the call in the decision log as an assumption", async () => {
    const { tools, calls } = sourcesOf();
    const answered = await toolNamed(tools, REVIEW_ANSWER_COMMENT_TOOL).handler({ commentId: "RC-12-001", answer: "Fix it", why: WHY });

    assert.equal(answered.isError, undefined);
    assert.match(answered.text, /never posted to Azure DevOps/);
    assert.deepEqual(calls.answered, [{ commentId: "RC-12-001", answer: "Fix it" }]);
    assert.deepEqual(calls.decisions.map((decision) => [decision.what, decision.why, decision.assumption]), [["Answered review comment RC-12-001 of PR 12 in a person's place", WHY, true]]);
  });

  it("refuse the comment of a review that is not in scope or of no review, and answer nothing", async () => {
    const outOfScope = sourcesOf({ inScope: [], commentPr: { "RC-99-001": 99 } });
    const none = sourcesOf({ commentPr: {} });

    assert.match((await toolNamed(outOfScope.tools, REVIEW_ANSWER_COMMENT_TOOL).handler({ commentId: "RC-99-001", answer: "No", why: WHY })).text, /Pull request 99 is no review of this flow execution's PBI/);
    assert.match((await toolNamed(none.tools, REVIEW_ANSWER_COMMENT_TOOL).handler({ commentId: "RC-1-1", answer: "No", why: WHY })).text, /is no comment of any review/);
    assert.deepEqual([outOfScope.calls.answered, none.calls.answered], [[], []]);
  });

  it("start the fix task as the Coordinator's worker, with the run's id, and keep it in the decision log", async () => {
    const { tools, calls } = sourcesOf();
    const fixed = await toolNamed(tools, REVIEW_FIX_TOOL).handler({ prId: 12, why: WHY });

    assert.equal(fixed.isError, undefined);
    assert.match(fixed.text, /XT-12-009 created on PBI-12/);
    assert.match(fixed.text, /your worker task: your task waits for it/);
    assert.deepEqual(calls.fixes, [{ vault: "docs", prId: 12, runId: 7 }]);
    assert.deepEqual(calls.asked, [{ workerId: "implementation", message: "A fix task for the open comments of PR 12." }]);
    assert.deepEqual(calls.decisions.map((decision) => decision.what), ["Started fix task XT-12-009 for 1 comment(s) of PR 12"]);
  });

  it("start nothing while an Ask flow's person has not approved the fix agent, and say why", async () => {
    const { tools, calls } = sourcesOf({ refusal: 'no call to "implementation": waiting for Q-12-004' });
    const fixed = await toolNamed(tools, REVIEW_FIX_TOOL).handler({ prId: 12, why: WHY });

    assert.equal(fixed.isError, true);
    assert.match(fixed.text, /waiting for Q-12-004/);
    assert.deepEqual([calls.fixes, calls.decisions], [[], []]);
  });

  it("start nothing for a review out of scope, without a fix agent, or that PowerLoom refuses", async () => {
    const outOfScope = sourcesOf({ inScope: [] });
    const noAgent = sourcesOf({ fixAgent: null });
    const refused = sourcesOf({ fixFails: "Every open comment of pull request 12 is in an open fix task already (XT-12-008)." });

    assert.match((await toolNamed(outOfScope.tools, REVIEW_FIX_TOOL).handler({ prId: 12, why: WHY })).text, /is no review of this flow execution's PBI/);
    assert.match((await toolNamed(noAgent.tools, REVIEW_FIX_TOOL).handler({ prId: 12, why: WHY })).text, /No agent node of this flow takes fix tasks/);
    assert.match((await toolNamed(refused.tools, REVIEW_FIX_TOOL).handler({ prId: 12, why: WHY })).text, /already \(XT-12-008\)/);
    assert.deepEqual([outOfScope.calls.fixes, noAgent.calls.fixes, refused.calls.decisions], [[], [], []]);
  });
});
