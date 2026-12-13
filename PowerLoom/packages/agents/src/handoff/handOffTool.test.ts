import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_RUN_CONFIG, assignableTypes } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { z } from "zod";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { commitCreatedTasks } from "../taskCreation/commitCreatedTasks";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TaskCommitContext } from "../taskCreation/models/TaskCommitContext";
import type { TaskCreationLimits } from "../taskCreation/models/TaskCreationLimits";
import { createHandOffTool } from "./handOffTool";
import { RefusedUserChoices } from "./RefusedUserChoices";

const LIMITS: TaskCreationLimits = { depth: 1, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0, agentId: "planning", optionNames: ["maxTasksPerPbi", "Agent tasks per PBI"] };
const noDuplicates = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;
const userStep = { action: "Check the container's TTL", source: "portal", resource: "Cosmos zz-stage (stage)", query: null, timeRange: null, reportBack: "The TTL value" };

function setup(limits: Partial<TaskCreationLimits> = {}, canAssign = ["research", "implement"]) {
  const tasks: CreatedTask[] = [];
  const tool = createHandOffTool(canAssign, tasks, noDuplicates, new ReadLog("PBI 34881: expired orders stay open"), { ...LIMITS, ...limits });

  return { tasks, tool };
}

function handOff(overrides: Record<string, unknown> = {}) {
  return {
    to: "person",
    item: "task",
    intent: "review",
    gate: "approve",
    title: "Review the plan for expired orders",
    package: { body: "The plan archives orders past their expiry (step 2).", results: ["RUN-812"], items: [], notes: ["shop/orders/expiry.md"] },
    goal: "Approve the plan or name the changes.",
    done_when: "approve, or the changes to make",
    out_of_scope: null,
    effort: "lookup",
    reason: "Implementation starts only on an approved plan.",
    evidence: [{ source: "S0", ref: "PBI description", note: "orders past their expiry stay open" }],
    blocking: true,
    depends_on: [],
    options: [],
    steps: [],
    doc_path: null,
    ...overrides,
  };
}

type SentItem = Record<string, any>;

// Commits the tasks through a PowerLoom that records the items it is sent and numbers them ID-1, ID-2, ...
async function commitRecorded(tasks: CreatedTask[], context: TaskCommitContext = CONTEXT) {
  const { steps, fetcher } = fakePowerLoom({ results: [{ ids: tasks.map((_, index) => `ID-${index + 1}`), created: tasks.map(() => true) }] });
  const ids = await commitCreatedTasks({} as PowerLoomDb, "http://powerloom.test", { rootRunId: 812, stepKey: "created" }, context, tasks, fetcher);
  const items = steps.flatMap((step) => step.outputs.flatMap((output) => (output.kind === "items" ? (output.payload as { items: SentItem[] }).items : [])));
  const handoffs = items.flatMap((item) => (item.handoff ? [item.handoff as SentItem] : []));

  return { ids, items, handoffs };
}

const CONTEXT = { pbiId: null, vault: "demo", docsVault: "demo", parentTaskId: "PT-1", agent: "planning", runId: 812, depth: 1 };

describe("hand_off", () => {
  it("offers a person and the task types the config allows", () => {
    const { tool } = setup({}, ["implement"]);
    const input = z.object(tool.input);

    assert.equal(input.safeParse(handOff()).success, true);
    assert.equal(input.safeParse(handOff({ to: "implement", intent: "continue", gate: "none" })).success, true);
    assert.equal(input.safeParse(handOff({ to: "research" })).success, false);
  });

  // The run config narrows the agent's own task types before the tool is built; the handler refuses what is left out too.
  it("refuses a task type the run config doesn't allow and still asks a person", async () => {
    const config = { ...DEFAULT_RUN_CONFIG, createTasks: ["planning"] };
    const { tasks, tool } = setup({}, assignableTypes(config, ["research", "planning", "implement"]));
    const input = z.object(tool.input);

    const refused = await tool.handler(handOff({ to: "implement", intent: "continue", gate: "none" }));
    const asked = await tool.handler(handOff({ intent: "ask", gate: "answer", item: "question" }));
    const reviewed = await tool.handler(handOff());
    const planned = await tool.handler(handOff({ to: "planning", intent: "continue", gate: "none", title: "Plan again" }));

    assert.equal(input.safeParse(handOff({ to: "implement", intent: "continue", gate: "none" })).success, false);
    assert.match(refused.text, /"implement" isn't a task type this run may create \(allowed: planning\); a person can always be asked/);
    assert.equal(refused.isError, true);
    assert.deepEqual([asked.isError, reviewed.isError, planned.isError], [undefined, undefined, undefined]);
    assert.equal(tasks.length, 3);
  });

  it("lets a run that may create nothing hand work only to a person", async () => {
    const { tasks, tool } = setup({}, assignableTypes({ ...DEFAULT_RUN_CONFIG, createTasks: [] }, ["research", "implement"]));

    const refused = await tool.handler(handOff({ to: "implement", intent: "continue", gate: "none" }));
    const reviewed = await tool.handler(handOff());

    assert.match(refused.text, /\(it may create none\); a person can always be asked/);
    assert.equal(reviewed.isError, undefined);
    assert.equal(tasks.length, 1);
  });

  it("gives a review with gate approve the fixed answers", async () => {
    const { tasks, tool } = setup();

    const result = await tool.handler(handOff());

    assert.equal(result.text, "Noted as new:1 for user; it is created when your run succeeds.");
    assert.deepEqual(tasks[0].steps.map((step) => step.reportBack), ["Choose Approve or Request changes in the form", "Choose OK or Correct in the form"]);
    assert.deepEqual(tasks[0].form?.fields.map((field) => [field.id, field.kind, field.options]), [["decision", "select", ["Approve", "Request changes"]], ["facts", "select", ["OK", "Correct"]], ["changes", "text", []], ["corrections", "text", []]]);
    assert.equal(tasks[0].form?.fields[0].required, true);
    assert.deepEqual(tasks[0].handoff, { intent: "review", gate: "approve", package: { body: "The plan archives orders past their expiry (step 2).", refs: { results: ["RUN-812"], items: [], notes: ["shop/orders/expiry.md"] } } });
  });

  it("refuses a gate approve that isn't a person's review, or that brings its own steps", async () => {
    const { tasks, tool } = setup();

    const toAgent = await tool.handler(handOff({ to: "implement", intent: "continue" }));
    const asQuestion = await tool.handler(handOff({ item: "question" }));
    const ownSteps = await tool.handler(handOff({ steps: [userStep] }));

    assert.match(toAgent.text, /gate approve needs to: person, item: task, intent: review/);
    assert.match(asQuestion.text, /gate approve needs to: person, item: task, intent: review/);
    assert.match(ownSteps.text, /gate approve has fixed answers/);
    assert.equal(tasks.length, 0);
  });

  it("commits an Auto run's user-visible gap question unanswered, while its other recommended questions are answered", async () => {
    const { tasks, tool } = setup();
    const gap = { item: "question", intent: "ask", gate: "none", options: ["Largest limit", "Smallest limit"], recommended: "Largest limit" };

    await tool.handler(handOff({ ...gap, title: "Which limit shows?", goal: "Which limit shows for several facilities?", user_decides: true }));
    await tool.handler(handOff({ ...gap, title: "Which limit is logged?", goal: "Which limit is logged?" }));
    const { items } = await commitRecorded(tasks, { ...CONTEXT, approval: "auto" });

    assert.deepEqual(items.map((item) => [item.data.userDecides ?? false, item.autoAnswer === null]), [[true, true], [false, false]]);
  });

  it("keeps a refused user choice open until a call with its title is noted", async () => {
    const refused = new RefusedUserChoices();
    const tool = createHandOffTool([], [], noDuplicates, new ReadLog("PBI 34881: expired orders stay open"), LIMITS, undefined, undefined, undefined, undefined, refused);
    const gap = { item: "question", intent: "ask", gate: "none", title: "Which limit shows?", goal: "Which limit shows?", user_decides: true };

    await tool.handler(handOff({ ...gap, blocking: false }));
    const afterRefusal = refused.any;
    await tool.handler(handOff(gap));

    assert.deepEqual([afterRefusal, refused.any], [true, false]);
  });

  it("refuses user_decides on anything but a blocking question to a person", async () => {
    const { tasks, tool } = setup();

    const onTask = await tool.handler(handOff({ intent: "ask", gate: "none", steps: [userStep], user_decides: true }));
    const toAgent = await tool.handler(handOff({ to: "research", intent: "ask", gate: "none", user_decides: true }));
    const nonBlocking = await tool.handler(handOff({ item: "question", intent: "ask", gate: "answer", blocking: false, user_decides: true }));

    assert.match(onTask.text, /user_decides is for a question to a person/);
    assert.match(toAgent.text, /user_decides is for a question to a person/);
    assert.match(nonBlocking.text, /needs blocking true/);
    assert.equal(tasks.length, 0);
  });

  it("refuses a review or a gate answer for an agent, a question for an agent and a person's task without steps", async () => {
    const { tool } = setup();

    const review = await tool.handler(handOff({ to: "research", gate: "none" }));
    const answer = await tool.handler(handOff({ to: "research", intent: "ask", gate: "answer" }));
    const question = await tool.handler(handOff({ to: "research", item: "question", intent: "ask", gate: "none" }));
    const noSteps = await tool.handler(handOff({ intent: "ask", gate: "none" }));

    assert.match(review.text, /a review goes to a person/);
    assert.match(answer.text, /gate answer is for a person's question or task/);
    assert.match(question.text, /a question goes to the user/);
    assert.match(noSteps.text, /a task for the user needs steps/);
  });

  it("refuses package refs that aren't runs, item ids or earlier new:<n>", async () => {
    const { tool } = setup();

    const result = await tool.handler(handOff({ package: { body: "x", results: ["812"], items: ["new:1", "Q-1-001", "TASK-DT-1-002"], notes: [] } }));

    assert.match(result.text, /package result "812" is not RUN-<id>/);
    assert.match(result.text, /package item "new:1" is neither/);
    assert.doesNotMatch(result.text, /Q-1-001|TASK-DT-1-002/);
  });

  it("caps agent targets but never a person", async () => {
    const { tool } = setup({ depth: 3 });

    const toAgent = await tool.handler(handOff({ to: "research", intent: "ask", gate: "none" }));
    const toPerson = await tool.handler(handOff({ intent: "ask", gate: "answer", item: "question" }));

    assert.match(toAgent.text, /depth limit 3 reached/);
    assert.equal(toPerson.isError, undefined);
  });

  it("names the option to raise, with the agent's id, when a cap is reached", async () => {
    const { tool } = setup({ createdOnPbi: 15 });

    const atPbiCap = await tool.handler(handOff({ to: "research", intent: "ask", gate: "none" }));
    const atDepth = await setup({ depth: 3 }).tool.handler(handOff({ to: "research", intent: "ask", gate: "none" }));

    assert.ok(atPbiCap.text.includes('hand_off to a person what is still open; to ask for a higher limit, give that task a step with source powerloom and target {setting: "agent.option", agentId: "planning", key: "maxTasksPerPbi", value: <proposed>}'));
    assert.match(atDepth.text, /key: "maxDepth"/);
  });

  it("accepts a person's task whose step changes a PowerLoom setting and stores the target with the step", async () => {
    const { tasks, tool } = setup();
    const target = { setting: "pbi.repos", adoId: 39657, add: ["MobileApi"] };
    const step = { ...userStep, action: "Add MobileApi to the PBI's repos", source: "powerloom", resource: "PBI-39657 repos", target };
    const input = z.object(tool.input).parse(handOff({ intent: "ask", gate: "none", steps: [step] }));

    const result = await tool.handler(input);
    const { items } = await commitRecorded(tasks);

    assert.equal(result.isError, undefined);
    assert.deepEqual((items[0].data as { steps: { target: unknown }[] }).steps[0].target, { setting: "pbi.repos", adoId: 39657, add: ["MobileApi"], remove: [] });
    assert.ok(items[0].body.includes("**Changes:** PBI-39657 repos: add MobileApi"));
  });

  it("refuses the step that describes a PowerLoom setting in prose and the powerloom step without a target", async () => {
    const { tasks, tool } = setup();
    const prose = { ...userStep, source: "other", action: "Raise Agent tasks per PBI to 25", resource: "better-refinement Config" };
    const bare = { ...userStep, source: "powerloom", action: "Add MobileApi to PBI-39657", resource: "PBI-39657 repos" };

    const inProse = await tool.handler(handOff({ intent: "ask", gate: "none", steps: [prose] }));
    const withoutTarget = await tool.handler(handOff({ intent: "ask", gate: "none", steps: [userStep, bare] }));

    assert.match(inProse.text, /step 1: this is a PowerLoom setting: give source powerloom and its target \(pbi\.repos/);
    assert.match(withoutTarget.text, /step 2: source powerloom needs a target/);
    assert.equal(tasks.length, 0);
  });

  it("commits a review chain: the gated human task, its hand-off, and the implementation task that depends on it", async () => {
    const { tasks, tool } = setup();
    await tool.handler(handOff());
    await tool.handler(handOff({ to: "implement", intent: "continue", gate: "none", title: "Implement the plan", package: { body: "Implement the approved plan.", results: [], items: ["new:1"], notes: [] }, depends_on: ["new:1"] }));

    const { ids, items, handoffs } = await commitRecorded(tasks);

    assert.deepEqual(ids, ["ID-1", "ID-2"]);
    assert.equal(items[0].kind, "human");
    assert.match(items[0].body, /### Step 1: Review "Review the plan for expired orders" and decide/);
    assert.doesNotMatch(items[0].body, /Handed off by|Read with ref_read/);
    assert.match(items[0].data.handoffContext, /^\*\*Handed off by\*\* PT-1 \(planning, RUN-812\): review the sender's output/);
    assert.match(items[0].data.handoffContext, /Read with ref_read: Results RUN-812\n\nDocs notes: shop\/orders\/expiry\.md/);
    assert.deepEqual(items[1].data.dependsOn, ["new:1"]);
    assert.deepEqual(items.map((item) => item.alias), ["new:1", "new:2"]);
    assert.deepEqual(handoffs.map((row) => [row.fromTaskId, row.fromAgent, row.toKind, row.intent, row.gate]), [
      ["PT-1", "planning", "human", "review", "approve"],
      ["PT-1", "planning", "agent", "continue", "none"],
    ]);
    assert.deepEqual(handoffs[1].refs.items, ["new:1"]);
  });

  it("adds no dependency for an existing open question it only names, and refuses it in depends_on", async () => {
    const { tasks, tool } = setup();
    const implement = { to: "implement", intent: "continue", gate: "none", title: "Implement the plan" };

    const refused = await tool.handler(handOff({ ...implement, depends_on: ["Q-26885-001"] }));
    await tool.handler(handOff({ ...implement, package: { body: "The team's question Q-26885-001 is still open.", results: [], items: ["Q-26885-001"], notes: [] } }));
    const { items } = await commitRecorded(tasks);

    assert.equal(refused.isError, true);
    assert.match(refused.text, /depends_on "Q-26885-001" existed before your run: name it in package\.items for the receiver to read, or in blocked_by/);
    assert.deepEqual(tasks.map((task) => task.dependsOn), [[]]);
    assert.deepEqual(items[0].data.dependsOn, []);
  });

  it("keeps a dependency on what the run made and on an earlier item the agent marks as blocking", async () => {
    const { tasks, tool } = setup();
    await tool.handler(handOff());
    await tool.handler(handOff({ to: "implement", intent: "continue", gate: "none", title: "Implement the plan", depends_on: ["new:1"], blocked_by: ["Q-26885-001"] }));
    const notAnItem = await tool.handler(handOff({ to: "research", intent: "continue", gate: "none", title: "Research", blocked_by: ["new:1"] }));
    const { items } = await commitRecorded(tasks);

    assert.match(notAnItem.text, /blocked_by "new:1" is not the id of an existing item: a task or hand-off you made in this run goes in depends_on/);
    assert.deepEqual(items[1].data.dependsOn, ["new:1", "Q-26885-001"]);
  });

  it("drops an earlier item from depends_on when it takes a call from before the rule again on resume", async () => {
    const { tasks, tool } = setup();
    const { blocked_by: _none, ...earlier } = z.object(tool.input).parse(handOff({ to: "implement", intent: "continue", gate: "none", depends_on: ["Q-26885-001"] }));

    const replayed = await tool.replayHandler!(earlier);

    assert.equal(replayed.isError, undefined);
    assert.deepEqual(tasks.map((task) => task.dependsOn), [[]]);
  });

  it("takes a call recorded before depends_on and blocked_by existed, on resume and live: the lists are empty", async () => {
    const { tasks, tool } = setup();
    const { blocked_by: _blocked, depends_on: _depends, ...old } = z.object(tool.input).parse(handOff({ to: "implement", intent: "continue", gate: "none" }));

    const replayed = await tool.replayHandler!(old);
    const live = await tool.handler({ ...old, title: "Another implementation" });

    assert.deepEqual([replayed.isError, live.isError], [undefined, undefined]);
    assert.deepEqual(tasks.map((task) => task.dependsOn), [[], []]);
  });

  it("keeps a question for a person short and the package apart, in the item's handoffContext and the hand-off row", async () => {
    const { tasks, tool } = setup();
    await tool.handler(handOff({ item: "question", intent: "ask", gate: "answer", goal: "Archive after 7 or 30 days?", options: ["7 days", "30 days"], recommended: "30 days" }));
    const { items, handoffs } = await commitRecorded(tasks);

    assert.equal(items[0].kind, "question");
    assert.equal(items[0].body, "Archive after 7 or 30 days?");
    assert.equal(items[0].data.recommended, "30 days");
    assert.match(items[0].data.handoffContext, /^\*\*Handed off by\*\* PT-1 \(planning, RUN-812\): answer this; the sender waits for it and runs again\.\n\nThe plan archives orders past their expiry \(step 2\)\./);
    assert.equal(handoffs[0].body, "The plan archives orders past their expiry (step 2).");
  });

  it("refuses a question for a person over the limits, naming the field and how long it may be", async () => {
    const { tasks, tool } = setup();

    const long = await tool.handler(handOff({ item: "question", intent: "ask", gate: "answer", goal: "q".repeat(301), reason: "r".repeat(400), options: ["short", "o".repeat(120)] }));
    const unknown = await tool.handler(handOff({ item: "question", intent: "ask", gate: "answer", options: ["A", "B"], recommended: "C" }));

    assert.equal(long.isError, true);
    assert.match(long.text, /goal \(the question\) is 301 characters; it may be at most 300/);
    assert.match(long.text, /reason \(why it matters\) is 400 characters; it may be at most 300/);
    assert.match(long.text, /option 2 is 120 characters; it may be at most 100/);
    assert.match(unknown.text, /recommended "C" is not one of the options/);
    assert.equal(tasks.length, 0);
  });

  it("gives the question limits to the goal and the reason in the schema, from the one place that sets them", () => {
    const { tool } = setup();
    const input = z.object(tool.input);
    const schema = z.toJSONSchema(input) as { properties: Record<string, { description?: string }> };
    const tooLong = input.safeParse(handOff({ item: "question", intent: "ask", gate: "answer", reason: "r".repeat(301) }));

    assert.match(schema.properties.goal.description ?? "", /For item question: the question itself, 1-2 sentences, at most 300 characters/);
    assert.equal(tooLong.success, false);
    assert.match(JSON.stringify(tooLong.error?.issues), /reason is longer than 300 characters: shorten it to 1-2 sentences/);
  });

  it("leaves the length of an agent's task and a person's task to the agent's own judgment", async () => {
    const { tasks, tool } = setup();

    const toAgent = await tool.handler(handOff({ to: "research", intent: "ask", gate: "none", goal: "g".repeat(2000) }));
    const task = await tool.handler(handOff({ intent: "ask", gate: "none", goal: "g".repeat(2000), steps: [userStep] }));

    assert.equal(toAgent.isError, undefined, toAgent.text);
    assert.equal(task.isError, undefined, task.text);
    assert.equal(tasks.length, 2);
  });
});

const DECISION_FORM = { fields: [{ id: "decision", label: "Approve the plan?", kind: "buttons", options: ["approve", "changes"] }, { id: "env", label: "Environment", kind: "select", options: ["dev", "stage"], default: "stage" }] };

describe("hand_off with an answer form", () => {
  it("describes the form to the agent, with its kinds and when to use it", () => {
    const { tool } = setup();
    const schema = z.toJSONSchema(z.object(tool.input)) as { properties: Record<string, { description?: string }> };

    assert.match(schema.properties.form.description ?? "", /buttons.*submits the form/);
    assert.match(schema.properties.form.description ?? "", /select.*multiselect.*switch.*checkbox.*text.*number/);
    assert.match(schema.properties.form.description ?? "", /label → value/);
    assert.equal(JSON.stringify(schema).split("preset controls the person fills in").length - 1, 1);
  });

  it("notes a question with a form, and the commit stores the form next to its options", async () => {
    const { tasks, tool } = setup();
    const input = z.object(tool.input).parse(handOff({ item: "question", intent: "ask", gate: "answer", options: ["approve", "changes"], form: DECISION_FORM }));

    const result = await tool.handler(input);
    const { items } = await commitRecorded(tasks);

    assert.equal(result.isError, undefined);
    assert.equal(tasks[0].form?.fields[0].required, true);
    assert.deepEqual((items[0].data as { form: unknown }).form, tasks[0].form);
    assert.equal(items[0].kind, "question");
  });

  it("notes a person's task with steps and a form, and stores both", async () => {
    const { tasks, tool } = setup();
    const input = z.object(tool.input).parse(handOff({ intent: "ask", gate: "none", steps: [userStep], form: { fields: [{ id: "ttl", label: "TTL in days", kind: "number" }] } }));

    await tool.handler(input);
    const { items } = await commitRecorded(tasks);

    assert.equal(items[0].kind, "human");
    assert.equal((items[0].data as { steps: unknown[] }).steps.length, 1);
    assert.equal((items[0].data as { form: { fields: { id: string }[] } }).form.fields[0].id, "ttl");
  });

  it("tells the agent what is wrong with a form and notes nothing", async () => {
    const { tasks, tool } = setup();

    const kind = await tool.handler(handOff({ intent: "ask", gate: "none", steps: [userStep], form: { fields: [{ id: "x", label: "X", kind: "slider" }] } }));
    const options = await tool.handler(handOff({ intent: "ask", gate: "none", steps: [userStep], form: { fields: [{ id: "x", label: "X", kind: "select", options: ["only"] }] } }));
    const twoButtons = await tool.handler(handOff({ intent: "ask", gate: "none", steps: [userStep], form: { fields: [DECISION_FORM.fields[0], { id: "b", label: "B", kind: "buttons", options: ["x", "y"] }] } }));

    assert.match(kind.text, /Not created, fix and retry: Form field 1 has the kind `slider`/);
    assert.match(options.text, /give 2 to 20 `options`/);
    assert.match(twoButtons.text, /at most one buttons field/);
    assert.deepEqual([kind.isError, options.isError, twoButtons.isError], [true, true, true]);
    assert.equal(tasks.length, 0);
  });

  it("commits a person's question with options and no form with its options as buttons (KI-027)", async () => {
    const { tasks, tool } = setup();
    const input = z.object(tool.input).parse(handOff({ item: "question", intent: "ask", gate: "answer", goal: "Run this test plan? 10 cases for PBI 41239", options: ["Run the test plan", "Change the test plan first"], recommended: "Run the test plan" }));

    const result = await tool.handler(input);
    const { items } = await commitRecorded(tasks);

    assert.equal(result.isError, undefined);
    assert.deepEqual((items[0].data as { form: unknown }).form, { fields: [{ id: "answer", label: "Your answer", kind: "buttons", options: ["Run the test plan", "Change the test plan first"], required: true, default: null }] });
    assert.equal(items[0].data.recommended, "Run the test plan");
  });

  it("leaves out options that can't be controls instead of refusing, and keeps a one-option question and a task without a form", async () => {
    const { tasks, tool } = setup();

    const repeated = await tool.handler(handOff({ item: "question", intent: "ask", gate: "answer", goal: "Archive after how long?", options: ["30 days", " 30 days", "", "7 days", "o".repeat(95)] }));
    const single = await tool.handler(handOff({ item: "question", intent: "ask", gate: "answer", goal: "What is the cut-off?", options: ["30 days", "30 days"] }));
    const task = await tool.handler(handOff({ intent: "ask", gate: "none", steps: [userStep], options: ["a", "b"] }));
    const { items } = await commitRecorded(tasks);

    assert.deepEqual([repeated.isError, single.isError, task.isError], [undefined, undefined, undefined]);
    assert.deepEqual(items[0].data.form.fields[0].options, ["30 days", "7 days", "o".repeat(95)]);
    assert.equal("form" in items[1].data, false);
    assert.equal("form" in items[2].data, false);
  });

  it("refuses a form for an agent and for a review with fixed answers", async () => {
    const { tasks, tool } = setup();

    const toAgent = await tool.handler(handOff({ to: "research", intent: "ask", gate: "none", form: DECISION_FORM }));
    const approve = await tool.handler(handOff({ form: DECISION_FORM }));

    assert.match(toAgent.text, /a form is for a person's task or question/);
    assert.match(approve.text, /gate approve has fixed answers: leave the form out/);
    assert.equal(tasks.length, 0);
  });
});

describe("hand_off user_decides with form defaults (KI-064)", () => {
  const choice = (id: string, defaultValue?: string) => ({ id, label: id, kind: "select", options: ["Never created again", "Created again"], ...(defaultValue ? { default: defaultValue } : {}) });
  const question = { item: "question", intent: "ask", gate: "answer", blocking: true, user_decides: true, goal: "Which rules apply?", options: ["a", "b"] };

  it("refuses a user_decides question whose selects carry defaults", async () => {
    const { tasks, tool } = setup();

    const preset = await tool.handler(handOff({ ...question, form: { fields: [choice("offender", "Never created again"), choice("hospice", "Created again"), choice("reemit", "Never created again")] } }));

    assert.equal(preset.isError, true);
    assert.match(preset.text, /no preset: remove the form defaults/);
    assert.equal(tasks.length, 0);
  });

  it("accepts the same form without defaults, and keeps defaults on a question that is not user_decides", async () => {
    const { tasks, tool } = setup();

    const plain = await tool.handler(handOff({ ...question, form: { fields: [choice("offender"), choice("hospice"), choice("reemit")] } }));
    const ordinary = await tool.handler(handOff({ ...question, user_decides: false, title: "Another question", form: { fields: [choice("offender", "Never created again")] } }));

    assert.deepEqual([plain.isError, ordinary.isError], [undefined, undefined]);
    assert.equal(tasks[1].form?.fields[0].default, "Never created again");
  });
});
