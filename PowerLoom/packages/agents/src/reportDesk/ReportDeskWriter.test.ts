import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import { ReportDeskWriter } from "./ReportDeskWriter";

const REPORT_ID = "0199c3a2-7d4e-7b21-9c3f-0a1b2c3d4e5f";
const MISSING_BOTH = "a proposed record (propose_record) and a draft reply (draft_reply)";

const ISSUE = { type: "issue", title: "Sync drops the last page", text: "The reporter says the last page is missing." };
const QUESTION = { type: "question", title: "Keep drafts?", text: "Unclear whether drafts stay.", default: ["Keep them"], options: ["Keep them", "Delete them"] };
const WWW = { type: "www", title: "Wrong vault written", text: "A note went to the wrong vault.", fault: "Agent", planned: "Write to the task's vault", happened: "Wrote to another" };
const DUPLICATE = { type: "duplicate", title: "Sync drops the last page", text: "Adds the build.", duplicateOf: "KI-012" };

function toolOf(writer: ReportDeskWriter, name: string) {
  return writer.tools().find((tool) => tool.name === name)!;
}

// As the runtimes call a tool: the input through its schema first, then the handler.
async function call(writer: ReportDeskWriter, name: string, input: unknown) {
  const tool = toolOf(writer, name);
  const parsed = z.object(tool.input).safeParse(input);

  if (!parsed.success) {
    return { text: parsed.error.message, isError: true };
  }

  return tool.handler(parsed.data);
}

// Stands in for PowerLoom's run outputs endpoint: records what was posted and answers with `status`.
function fakeApi(status = 200) {
  const posts: { url: string; body: unknown }[] = [];
  const fetcher = (async (input: Request | string | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);

    posts.push({ url: request.url, body: await request.json() });

    const answer = status === 200 ? { replayed: false, results: [], lines: [] } : { title: "Refused", status, detail: "refused" };

    return new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  return { fetcher, posts };
}

function targetOf(data: unknown = { reportId: REPORT_ID }): WriterTarget {
  return { deps: { powerloomUrl: "http://powerloom.test" }, task: { id: "PR-004", data }, runId: 7, rootRunId: 3, agentId: "report-desk" } as unknown as WriterTarget;
}

async function drafted(fetcher?: typeof fetch): Promise<ReportDeskWriter> {
  const writer = new ReportDeskWriter(fetcher);

  await call(writer, "propose_record", ISSUE);
  await call(writer, "draft_reply", { text: "Thank you, we will record it." });

  return writer;
}

describe("propose_record", () => {
  it("keeps exactly the names the approval reads, with empty lists and no unset fields", async () => {
    const writer = new ReportDeskWriter();

    const answer = await call(writer, "propose_record", { ...ISSUE, somethingElse: 1 });

    assert.equal(answer.isError, undefined);
    assert.deepEqual(writer.commitDraft(), { proposal: { ...ISSUE, default: [], options: [] }, reply: null });
  });

  it("takes each type with its own fields", async () => {
    const none = { type: "none", title: "Not a problem", text: "A thank-you mail." };

    for (const proposal of [ISSUE, QUESTION, WWW, DUPLICATE, none]) {
      const answer = await call(new ReportDeskWriter(), "propose_record", { ...proposal, reason: "Searched the registers." });

      assert.equal(answer.isError, undefined, answer.text);
    }
  });

  it("refuses a type without the fields it needs", async () => {
    const cases: [object, RegExp][] = [
      [{ ...ISSUE, type: "question" }, /needs default.*needs options/],
      [{ ...ISSUE, type: "www" }, /needs fault.*needs planned.*needs happened/],
      [{ ...ISSUE, type: "duplicate" }, /needs duplicateOf/],
    ];

    for (const [proposal, problem] of cases) {
      const answer = await call(new ReportDeskWriter(), "propose_record", proposal);

      assert.equal(answer.isError, true);
      assert.match(answer.text, problem);
    }
  });

  it("refuses another type's fields", async () => {
    const answer = await call(new ReportDeskWriter(), "propose_record", { ...ISSUE, options: ["a"], fault: "Human", duplicateOf: "KI-001" });

    assert.equal(answer.isError, true);
    assert.match(answer.text, /options goes with type question only.*fault goes with type www only.*duplicateOf goes with type duplicate only/);
  });

  it("refuses a heading line in the text", async () => {
    const answer = await call(new ReportDeskWriter(), "propose_record", { ...ISSUE, text: "Fine.\n## KI-999 A record of its own" });

    assert.equal(answer.isError, true);
    assert.match(answer.text, /heading lines/);
  });

  it("refuses values past their limits or of the wrong shape", async () => {
    const refused = [
      { ...ISSUE, type: "estimate" },
      { ...ISSUE, title: "x".repeat(121) },
      { ...ISSUE, title: "Two\nlines" },
      { ...ISSUE, title: "   " },
      { ...ISSUE, text: "x".repeat(601) },
      { ...ISSUE, reason: "x".repeat(301) },
      { ...QUESTION, default: ["Two\nlines"] },
      { ...WWW, fault: "Nobody" },
      { ...DUPLICATE, duplicateOf: "PR-001" },
      { ...DUPLICATE, duplicateOf: "KI-012 and more" },
    ];

    for (const proposal of refused) {
      const answer = await call(new ReportDeskWriter(), "propose_record", proposal);

      assert.equal(answer.isError, true, JSON.stringify(proposal).slice(0, 120));
    }
  });

  it("lets the last accepted call win; a refused one changes nothing", async () => {
    const writer = new ReportDeskWriter();

    await call(writer, "propose_record", ISSUE);
    await call(writer, "propose_record", DUPLICATE);
    await call(writer, "propose_record", { ...ISSUE, type: "www" });

    assert.deepEqual(writer.commitDraft(), { proposal: { ...DUPLICATE, default: [], options: [] }, reply: null });
  });
});

describe("draft_reply", () => {
  it("takes up to 1500 characters, the last call winning", async () => {
    const writer = new ReportDeskWriter();

    await call(writer, "draft_reply", { text: "First" });
    await call(writer, "draft_reply", { text: "x".repeat(1500) });
    const tooLong = await call(writer, "draft_reply", { text: "y".repeat(1501) });
    const empty = await call(writer, "draft_reply", { text: "  " });

    assert.deepEqual([tooLong.isError, empty.isError], [true, true]);
    assert.deepEqual(writer.commitDraft(), { proposal: null, reply: "x".repeat(1500) });
  });
});

describe("ReportDeskWriter", () => {
  it("blocks a task that names no report before a run starts", () => {
    const writer = new ReportDeskWriter();
    const problemOf = (data: unknown) => writer.inputProblem({ data } as never);

    assert.equal(problemOf({ reportId: REPORT_ID }), null);

    for (const data of [null, {}, { reportId: "" }, { reportId: "PR-004" }, { reportId: 7 }]) {
      assert.match(problemOf(data) ?? "", /names no received report/, JSON.stringify(data));
    }
  });

  it("says what is missing until both outputs are drafted", async () => {
    const writer = new ReportDeskWriter();

    assert.deepEqual(writer.settlement(), { kind: "missing", output: MISSING_BOTH });
    assert.match(writer.completionProblem() ?? "", /propose_record.*draft_reply/);

    await call(writer, "propose_record", ISSUE);

    assert.deepEqual(writer.settlement(), { kind: "missing", output: "a draft reply (draft_reply)" });

    await call(writer, "draft_reply", { text: "Thanks." });

    assert.equal(writer.settlement(), null);
    assert.equal(writer.completionProblem(), null);
  });

  it("sends the proposal and reply as its run's report-proposal output for its task's report", async () => {
    const { fetcher, posts } = fakeApi();
    const writer = await drafted(fetcher);

    assert.deepEqual(await writer.commit(targetOf()), []);
    assert.equal(posts.length, 1);
    assert.equal(posts[0].url, "http://powerloom.test/api/runs/7/outputs");
    assert.deepEqual(posts[0].body, {
      rootRunId: 3,
      stepKey: "report-desk",
      outputs: [{ kind: "report-proposal", payload: { reportId: REPORT_ID, taskId: "PR-004", proposal: { ...ISSUE, default: [], options: [] }, reply: "Thank you, we will record it." } }],
    });
  });

  it("fails the commit when PowerLoom refuses the output", async () => {
    const { fetcher } = fakeApi(400);
    const writer = await drafted(fetcher);

    await assert.rejects(writer.commit(targetOf()), /PowerLoom refused the run outputs \(report-proposal\)/);
  });

  it("sends nothing with one output missing or no report named", async () => {
    const { fetcher, posts } = fakeApi();
    const onlyProposal = new ReportDeskWriter(fetcher);
    const onlyReply = new ReportDeskWriter(fetcher);

    await call(onlyProposal, "propose_record", ISSUE);
    await call(onlyReply, "draft_reply", { text: "Thanks." });

    await onlyProposal.commit(targetOf());
    await onlyReply.commit(targetOf());
    await (await drafted(fetcher)).commit(targetOf({}));

    assert.equal(posts.length, 0);
  });
});
