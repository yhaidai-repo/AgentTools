import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDeps } from "../models/AgentDeps";
import type { BetterReviewRun } from "./models/BetterReviewRun";
import type { CodeRuleDraft } from "./models/CodeRuleDraft";
import { saveRules } from "./saveCodeRules";

type Sent = { url: string; body: { scope: string; repo: string | null; rules: { rule: string; source: string; identity: string; category: string }[] } };

const REPO_RULE: CodeRuleDraft = { kind: "decision", rule: "Synthetic decision", appliesTo: "Demo", reason: "Synthetic", category: "Data access", categoryReason: null, scope: "repo", example: null, source: "PR 7, RC-7-001", sourceText: "Synthetic answer" };
const GLOBAL_RULE: CodeRuleDraft = { ...REPO_RULE, rule: "Never log a token", scope: "global", category: "Security", categoryReason: "none of the starter ones", example: { language: "ts", do: "log(redact(token))", dont: "log(token)" }, source: "PR 7, ADO thread 5 by Dana" };

const deps = { powerloomUrl: "http://powerloom:8080", docsVaultName: "demo" } as unknown as AgentDeps;

function runWith(...rules: CodeRuleDraft[]): BetterReviewRun {
  return { context: { repo: { name: "Demo" } }, draft: { rules } } as unknown as BetterReviewRun;
}

function answering(sent: Sent[], answer: (call: Sent) => { status: number; body: unknown }): typeof fetch {
  return (async (url: string, init: { body: string }) => {
    const call = { url, body: JSON.parse(init.body) } as Sent;
    const reply = answer(call);

    sent.push(call);

    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

describe("publishing a run's code rules", () => {
  it("sends the repo's rules and the global ones to PowerLoom's API, one note each, and gives each draft the id it got", async () => {
    const sent: Sent[] = [];
    const fetcher = answering(sent, (call) => ({ status: 200, body: { path: "code-rules/x.md", ids: call.body.rules.map((_, index) => `${call.body.scope === "global" ? "GR" : "RV"}-00${index + 1}`) } }));
    const saved = await saveRules(deps, runWith(REPO_RULE, GLOBAL_RULE), 5, "RT-7", fetcher);

    assert.deepEqual(sent.map((call) => [call.url, call.body.scope, call.body.repo]), [["http://powerloom:8080/api/vaults/demo/code-rules/append", "global", null], ["http://powerloom:8080/api/vaults/demo/code-rules/append", "repo", "Demo"]]);
    assert.deepEqual(saved.ids, ["RV-001", "GR-001"]);
    assert.deepEqual([saved.saved, saved.problem], [true, null]);
    assert.equal(sent[1].body.rules[0].source, "PR 7, RC-7-001 (RUN-5)");
    assert.deepEqual(sent[0].body.rules[0], { ...sent[0].body.rules[0], category: "Security", categoryReason: "none of the starter ones", example: { language: "ts", do: "log(redact(token))", dont: "log(token)" } });
  });

  it("gives a draft the same identity on a retry and another to a different rule, so the API adds nothing twice", async () => {
    const sent: Sent[] = [];
    const fetcher = answering(sent, (call) => ({ status: 200, body: { path: "p", ids: call.body.rules.map(() => "RV-001") } }));

    await saveRules(deps, runWith(REPO_RULE), 5, "RT-7", fetcher);
    await saveRules(deps, runWith(REPO_RULE), 6, "RT-7", fetcher);
    await saveRules(deps, runWith({ ...REPO_RULE, rule: "Another rule" }), 6, "RT-7", fetcher);

    assert.equal(sent[0].body.rules[0].identity, sent[1].body.rules[0].identity);
    assert.notEqual(sent[0].body.rules[0].identity, sent[2].body.rules[0].identity);
    assert.equal(sent[1].body.rules[0].source, "PR 7, RC-7-001 (RUN-6)");
  });

  it("keeps the rules in the review's details and says why when the API writes nothing, a vault that isn't mounted for one", async () => {
    const fetcher = answering([], () => ({ status: 409, body: { title: "Conflict", detail: "The folder of vault demo is missing: it may not be mounted. Nothing was written." } }));
    const saved = await saveRules(deps, runWith(REPO_RULE), 5, "RT-7", fetcher);

    assert.deepEqual(saved.ids, [null]);
    assert.equal(saved.saved, false);
    assert.match(saved.problem ?? "", /may not be mounted/);
  });

  it("calls nothing when the run learned nothing", async () => {
    const sent: Sent[] = [];
    const saved = await saveRules(deps, runWith(), 5, "RT-7", answering(sent, () => ({ status: 200, body: {} })));

    assert.deepEqual([sent.length, saved.ids, saved.saved], [0, [], true]);
  });
});
