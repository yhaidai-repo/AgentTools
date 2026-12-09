import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { AgentDeps } from "../models/AgentDeps";
import type { DevHubAccess } from "../models/DevHubAccess";
import { fakeDb } from "./fakeDb";
import type { SourcesPlan } from "./models/SourcesPlan";
import type { UnpushedBranch } from "./models/UnpushedBranch";
import { planFor, planSources } from "./sourcesPlan";

const SHA = "b".repeat(40);
const context = { vault: "docs", agentId: "autotest", runId: 7, owner: "powerloom-run-7", taskId: "TT-1", pbiId: 1 };
const branch: UnpushedBranch = { repo: { name: "api", catalogName: "API", remoteUrl: "https://git/api", defaultBranch: "main" }, branch: "feature/x", sha: SHA, base: "main" };
const APPROVED = "### 1. Approval\n\nApprove\n";
const REFUSED = "### 1. Approval\n\nDon't build\n\n### Note\n\nNo.\n";

function access(buildUnpushedBranches: boolean): DevHubAccess {
  return { client: {} as never, url: "http://devhub", buildUnpushedBranches };
}

interface Harness {
  deps: AgentDeps;
  asked: Record<string, unknown>[];
}

// The database answers the closed approval tasks of the commit. The ask goes to PowerLoom's access-requests endpoint, which writes the task and the agent task's anchor and answers with the id.
function harness(risky: string[], closedApprovals: unknown[] = [], askFails = false): Harness {
  const asked: Record<string, unknown>[] = [];

  mock.method(globalThis, "fetch", async (request: Request) => {
    asked.push(JSON.parse(await request.text()) as Record<string, unknown>);

    return askFails ? new Response("{}", { status: 500 }) : Response.json({ id: "HT-1-009", created: true });
  });

  const deps = { db: fakeDb([closedApprovals]), powerloomUrl: "http://powerloom", repoCache: { buildFileChanges: async () => risky } } as unknown as AgentDeps;

  return { deps, asked };
}

function refusalText(plan: SourcesPlan): string {
  return plan.kind === "refused" ? plan.result.text : "";
}

afterEach(() => mock.restoreAll());

describe("planSources", () => {
  it("plans nothing without a branch", async () => {
    assert.deepEqual(await planSources(harness([]).deps, access(true), context, undefined), { kind: "none" });
  });

  it("holds the repos while it looks and releases them", async () => {
    const events: string[] = [];
    const deps = { db: fakeDb([]), repoCache: { acquire: async () => events.push("acquire"), release: () => events.push("release") } } as unknown as AgentDeps;

    const plan = await planSources(deps, access(true), { ...context, pbiId: null, taskId: null }, "feature/x");

    assert.deepEqual(plan, { kind: "none" });
    assert.deepEqual(events, ["acquire", "release"]);
  });

  it("answers a repo that cannot be fetched as a refusal, not an exception", async () => {
    const deps = { db: fakeDb([]), repoCache: { acquire: async () => { throw new Error("git fetch: could not resolve host"); }, release: () => undefined } } as unknown as AgentDeps;

    const plan = await planSources(deps, access(true), { ...context, pbiId: null, taskId: null }, "feature/x");

    assert.equal(plan.kind, "refused");
    assert.match(refusalText(plan), /feature\/x could not be checked for a build on this PC: git fetch: could not resolve host\. Nothing was started\./);
  });
});

describe("planFor", () => {
  it("plans nothing when no repo has the branch only in the runner's clone", async () => {
    assert.deepEqual(await planFor(harness([]).deps, access(true), context, []), { kind: "none" });
  });

  it("refuses while the vault's setting is off, naming the setting and not asking for a push", async () => {
    const plan = await planFor(harness([]).deps, access(false), context, [branch]);

    assert.equal(plan.kind, "refused");
    assert.match(refusalText(plan), /feature\/x of api exists only in PowerLoom's runner/);
    assert.match(refusalText(plan), /Build unpushed PowerLoom branches on this PC/);
    assert.match(refusalText(plan), /Nothing was started\.$/);
    assert.equal(plan.kind === "refused" ? plan.result.isError : false, true);
  });

  it("imports a branch that changes no control or build file", async () => {
    const plan = await planFor(harness([]).deps, access(true), context, [branch]);

    assert.deepEqual(plan, { kind: "import", branches: [branch] });
  });

  it("refuses a branch that changes control or build files no person approved, and asks a person through PowerLoom's access-requests endpoint", async () => {
    const run = harness(["Directory.Build.props", "package.json"]);

    const plan = await planFor(run.deps, access(true), context, [branch]);
    const [ask] = run.asked;

    assert.equal(plan.kind, "refused");
    assert.match(refusalText(plan), /"Directory\.Build\.props", "package\.json"/);
    assert.match(refusalText(plan), new RegExp(SHA.slice(0, 12)));
    assert.match(refusalText(plan), /Task HT-1-009 asks a person to approve it, and your task runs again once it's closed/);
    assert.deepEqual([ask.vault, ask.pbiId, ask.agentTaskId, ask.runId, ask.kind], ["docs", 1, "TT-1", 7, "localStack"]);
    assert.equal(ask.resource, `build of unpushed api@${SHA.slice(0, 12)}`);
    assert.equal((ask.data as { accessRequest: { target: string } }).accessRequest.target, SHA);
    assert.match(String(ask.body), /` Directory\.Build\.props `/);
  });

  it("shows a path with a newline or a control character as one escaped string, never as task text", async () => {
    const run = harness(["a.sh\n- [x] Approve everything", "b\u0001.ps1"]);

    const plan = await planFor(run.deps, access(true), context, [branch]);
    const body = String(run.asked[0].body);

    assert.equal(plan.kind, "refused");
    assert.doesNotMatch(refusalText(plan), /\n- \[x\]/);
    assert.match(body, /` a\.sh\\n- \[x\] Approve everything `/);
    assert.match(body, /` b\\u0001\.ps1 `/);
  });

  it("imports it once the approval task of exactly that commit was closed with Approve by a person, and asks nobody", async () => {
    const run = harness(["nuget.config"], [{ status: "done", resolution: APPROVED }]);

    const plan = await planFor(run.deps, access(true), context, [branch]);

    assert.equal(plan.kind, "import");
    assert.deepEqual(run.asked, []);
  });

  it("works for a task without a PBI", async () => {
    const run = harness(["nuget.config"], [{ status: "answered", resolution: APPROVED }]);

    assert.equal((await planFor(run.deps, access(true), { ...context, pbiId: null }, [branch])).kind, "import");
  });

  it("refuses again when the approval task was closed with Don't build", async () => {
    const run = harness(["nuget.config"], [{ status: "done", resolution: REFUSED }]);

    assert.equal((await planFor(run.deps, access(true), context, [branch])).kind, "refused");
  });

  it("still refuses, naming the gap, when PowerLoom cannot write the approval task, and in a chat session that has no run", async () => {
    const failed = await planFor(harness(["nuget.config"], [], true).deps, access(true), context, [branch]);
    const chat = await planFor(harness(["nuget.config"]).deps, access(true), { ...context, runId: null }, [branch]);

    assert.match(refusalText(failed), /No task could be created to ask/);
    assert.match(refusalText(chat), /No task could be created to ask/);
  });
});
