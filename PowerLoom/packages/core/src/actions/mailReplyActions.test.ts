import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActionContext } from "../models/ActionContext";
import type { MailReplyRequest } from "../models/MailReplyRequest";
import type { PersonApprover } from "../models/PersonApprover";
import { closeItemAction } from "./closeItemAction";
import { replyToMailAction } from "./replyToMailAction";
import { runAction } from "./runAction";
import { sendOrProposeMailReply } from "./sendOrProposeMailReply";

const REQUEST: MailReplyRequest = { taskId: "WT-7", text: "Thanks", actor: "agent", runId: 5 };
const IN_RUN = { ...replyToMailAction, ...replyToMailAction.inRun! };

// A PowerLoom that notes which reply call it got, answering a send as told.
function powerloomNoting(sendAnswer: unknown = { ok: true, value: { ok: true, detail: "Sent to a@b.example." } }) {
  const calls: [string, MailReplyRequest][] = [];
  const powerloom = {
    sendMailReply: async (request: MailReplyRequest) => (calls.push(["send", request]), sendAnswer),
    proposeMailReply: async (request: MailReplyRequest) => (calls.push(["propose", request]), { ok: true, value: { itemId: "HT-3" } }),
  };

  return { calls, powerloom };
}

function contextOf(powerloom: unknown, approval?: "ask" | "auto", data: unknown = approval ? { runConfig: { approval } } : {}): ActionContext {
  const run = { runId: 5, task: { id: "WT-7", vault: "work", data } };

  return { actor: "agent", powerloom, run, callingRun: run } as unknown as ActionContext;
}

function chatContextOf(powerloom: unknown, approver?: PersonApprover): ActionContext {
  return { actor: "claude-code", powerloom, approver } as unknown as ActionContext;
}

// A person who answers as told, noting what they were asked and whether their yes was taken.
function personSaying(answer: "yes" | "no") {
  const asked: [string, unknown][] = [];
  const taken: string[] = [];
  const approver: PersonApprover = {
    async askToRun(action, input) {
      asked.push([action.name, input]);

      return answer === "yes"
        ? { ok: true, value: { take: async () => (taken.push(action.name), { ok: true, value: undefined }) } }
        : { ok: false, error: "You said no." };
    },
  };

  return { approver, asked, taken };
}

describe("sending or proposing a mail reply", () => {
  it("proposes, and sends nothing, in a run whose approval is ask", async () => {
    const { calls, powerloom } = powerloomNoting();

    const outcome = await sendOrProposeMailReply(contextOf(powerloom, "ask"), REQUEST);

    assert.deepEqual(calls, [["propose", REQUEST]]);
    assert.match(outcome.ok ? outcome.value.text : "", /^Nothing was sent: the user got the task HT-3/);
  });

  it("proposes in a run whose task sets no approval", async () => {
    const { calls, powerloom } = powerloomNoting();

    await sendOrProposeMailReply(contextOf(powerloom), REQUEST);

    assert.deepEqual(calls.map(([call]) => call), ["propose"]);
  });

  it("sends in a run whose approval is auto", async () => {
    const { calls, powerloom } = powerloomNoting();

    const outcome = await sendOrProposeMailReply(contextOf(powerloom, "auto"), REQUEST);

    assert.deepEqual(calls, [["send", REQUEST]]);
    assert.deepEqual(outcome, { ok: true, value: { text: "The reply was sent. Sent to a@b.example." } });
  });

  it("sends from a chat, which has no run", async () => {
    const { calls, powerloom } = powerloomNoting();

    await sendOrProposeMailReply(chatContextOf(powerloom), REQUEST);

    assert.deepEqual(calls.map(([call]) => call), ["send"]);
  });

  it("answers why a reply didn't go out, and passes PowerLoom's refusal on", async () => {
    const undelivered = powerloomNoting({ ok: true, value: { ok: false, detail: "a@b.example isn't a trusted address." } });
    const refused = powerloomNoting({ ok: false, error: "A reply to this mail was already sent." });

    assert.deepEqual(await sendOrProposeMailReply(chatContextOf(undelivered.powerloom), REQUEST), { ok: false, error: "The reply wasn't sent: a@b.example isn't a trusted address." });
    assert.deepEqual(await sendOrProposeMailReply(chatContextOf(refused.powerloom), REQUEST), { ok: false, error: "A reply to this mail was already sent." });
  });
});

describe("mail.reply", () => {
  it("answers the mail of the run's own task, whatever task a run's call names", async () => {
    const { calls, powerloom } = powerloomNoting();

    const outcome = await runAction(IN_RUN, contextOf(powerloom, "auto"), { text: "  Thanks  ", taskId: "WT-999" });

    assert.equal(outcome.ok, true);
    assert.deepEqual(calls, [["send", { taskId: "WT-7", text: "Thanks", actor: "agent", runId: 5 }]]);
  });

  it("takes the task a chat names, as the chat and with no run", async () => {
    const { calls, powerloom } = powerloomNoting();

    await runAction(replyToMailAction, chatContextOf(powerloom, personSaying("yes").approver), { taskId: "WT-9", text: "Thanks" });

    assert.deepEqual(calls, [["send", { taskId: "WT-9", text: "Thanks", actor: "claude-code", runId: null }]]);
  });

  it("is destructive: a sent mail can't be taken back", () => {
    assert.equal(replyToMailAction.effect, "destructive");
  });

  it("asks a chat's person about exactly this reply, and takes the yes before it sends", async () => {
    const { calls, powerloom } = powerloomNoting();
    const person = personSaying("yes");

    await runAction(replyToMailAction, chatContextOf(powerloom, person.approver), { taskId: "WT-9", text: " Thanks " });

    assert.deepEqual(person.asked, [["mail.reply", { taskId: "WT-9", text: "Thanks" }]]);
    assert.deepEqual(person.taken, ["mail.reply"]);
    assert.equal(calls.length, 1);
  });

  it("sends nothing from a chat whose person says no, or that can't ask", async () => {
    const { calls, powerloom } = powerloomNoting();
    const input = { taskId: "WT-9", text: "Thanks" };

    const refused = await runAction(replyToMailAction, chatContextOf(powerloom, personSaying("no").approver), input);
    const unasked = await runAction(replyToMailAction, chatContextOf(powerloom), input);

    assert.deepEqual(refused, { ok: false, error: "You said no." });
    assert.match(unasked.ok ? "" : unasked.error, /^mail\.reply needs a person's yes/);
    assert.equal(calls.length, 0);
  });

  it("asks nobody in a run: auto sends and ask proposes", async () => {
    const { calls, powerloom } = powerloomNoting();
    const person = personSaying("no");

    for (const approval of ["auto", "ask"] as const) {
      await runAction(IN_RUN, { ...contextOf(powerloom, approval), approver: person.approver }, { text: "Thanks" });
      await runAction(IN_RUN, contextOf(powerloom, approval), { text: "Thanks" });
    }

    assert.deepEqual(calls.map(([call]) => call), ["send", "send", "propose", "propose"]);
    assert.deepEqual(person.asked, []);
  });

  it("refuses a chat that names no task, an empty reply and one over 4000 characters", async () => {
    const { calls, powerloom } = powerloomNoting();
    const person = personSaying("yes");
    const context = chatContextOf(powerloom, person.approver);

    for (const input of [{ text: "Thanks" }, { taskId: "WT-9", text: "   " }, { taskId: "WT-9", text: "x".repeat(4001) }]) {
      assert.equal((await runAction(replyToMailAction, context, input)).ok, false);
    }

    assert.equal(calls.length, 0);
    assert.deepEqual(person.asked, []);
  });

  it("isn't run again when a continued run goes through its conversation", () => {
    assert.equal(replyToMailAction.replayOnResume, undefined);
  });
});

describe("closing a proposed mail reply", () => {
  const close = async (actor: string) => {
    const closed: string[] = [];
    const context = {
      actor,
      db: { select: () => ({ from: () => ({ where: async () => [{ data: { mailReplyProposal: { taskId: "WT-7" } } }] }) }) },
      powerloom: { closeItem: async () => (closed.push(actor), { ok: true, value: { status: "done" } }) },
    } as unknown as ActionContext;
    const outcome = await runAction(closeItemAction, context, { itemId: "HT-3", adoId: null, decision: "done", answers: { decision: "Send" } });

    return { outcome, closed };
  };

  it("is refused to a chat and to an agent", async () => {
    for (const actor of ["agent", "claude-code", "chat:codex"]) {
      const { outcome, closed } = await close(actor);

      assert.match(outcome.ok ? "" : outcome.error, /proposes a mail reply to the user: only a person/, actor);
      assert.deepEqual(closed, [], actor);
    }
  });

  it("is a person's", async () => {
    const { outcome, closed } = await close("human");

    assert.equal(outcome.ok, true);
    assert.deepEqual(closed, ["human"]);
  });
});
