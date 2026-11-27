import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CloseItemRequest } from "../models/CloseItemRequest";
import type { ActionContext } from "../models/ActionContext";
import { closeItemAction } from "./closeItemAction";
import { runAction } from "./runAction";

function recording(sent: CloseItemRequest[]): ActionContext {
  return { actor: "human", db: null, powerloom: { closeItem: async (request: CloseItemRequest) => { sent.push(request); return { ok: true, value: { status: "answered" } }; } } } as unknown as ActionContext;
}

describe("item_close", () => {
  it("takes answers per field and the comment, and sends the comment as the resolution", async () => {
    const sent: CloseItemRequest[] = [];

    const closed = await runAction(closeItemAction, recording(sent), { itemId: "Q-7-001", adoId: 7, decision: "answer", answers: { decision: "approve", teams: ["a"], notify: true, days: 3 }, comment: "  Ship it  " });

    assert.deepEqual(closed, { ok: true, value: { status: "answered" } });
    assert.deepEqual(sent, [{ itemId: "Q-7-001", adoId: 7, decision: "answer", resolution: "Ship it", hasAttachment: false, answers: { decision: "approve", teams: ["a"], notify: true, days: 3 } }]);
  });

  it("still closes an item without a form with the answer as the resolution", async () => {
    const sent: CloseItemRequest[] = [];

    await runAction(closeItemAction, recording(sent), { itemId: "Q-7-002", adoId: 7, decision: "answer", resolution: "Confirm" });

    assert.deepEqual([sent[0].resolution, sent[0].answers], ["Confirm", {}]);
  });

  it("refuses an answer value that is not a text, a list of texts, a flag or a number, and tells the agent the shape in its description", async () => {
    const refused = await runAction(closeItemAction, recording([]), { itemId: "Q-7-001", adoId: 7, decision: "answer", answers: { decision: { nested: 1 } } });

    assert.equal(refused.ok, false);
    assert.match(closeItemAction.description, /`answers` as \{fieldId: value\}/);
    assert.match(closeItemAction.description, /`comment` is the form's optional free text/);
  });

  it("never lets a chat or an agent answer the question that approves an action's call", async () => {
    const chain = { from: () => chain, where: async () => [{ data: { actionApproval: { action: "publish" } } }] };

    for (const actor of ["chat:claude-code", "agent:planning"]) {
      const sent: CloseItemRequest[] = [];

      const closed = await runAction(closeItemAction, { ...recording(sent), actor, db: { select: () => chain } } as unknown as ActionContext, { itemId: "Q-7-001", adoId: 7, decision: "answer", answers: { decision: "Approve" } });

      assert.match(closed.ok ? "" : closed.error, /only a person can answer or dismiss it/);
      assert.deepEqual(sent, []);
    }
  });

  describe("a proposal for a fact, known issue or open question", () => {
    function withProposal(actor: string, sent: CloseItemRequest[], actors: (string | undefined)[] = []): ActionContext {
      const chain = { from: () => chain, where: async () => [{ data: { fact: { project: "shop", claim: "A claim" } } }] };
      const context = recording(sent) as unknown as { powerloom: { closeItem: (request: CloseItemRequest, dryRun?: boolean, actor?: string) => Promise<unknown> } };
      const inner = context.powerloom.closeItem;

      context.powerloom.closeItem = (request, dryRun, caller) => (actors.push(caller), inner(request, dryRun, caller));

      return { ...context, actor, db: { select: () => chain } } as unknown as ActionContext;
    }

    const answer = { itemId: "Q-7-001", adoId: 7, decision: "answer" as const, answers: { decision: "Add as known issue" } };

    it("is refused to a chat or MCP assistant for every decision, pointing to register_add, and nothing is sent", async () => {
      const sent: CloseItemRequest[] = [];

      for (const request of [answer, { ...answer, answers: { decision: "Reject" } }, { ...answer, decision: "dismiss" as const, answers: {} }]) {
        const closed = await runAction(closeItemAction, withProposal("chat:claude", sent), request);

        assert.equal(closed.ok, false);
        assert.match(closed.ok ? "" : closed.error, /register_add/);
      }

      assert.deepEqual(sent, []);
    });

    it("is refused to an agent too", async () => {
      assert.equal((await runAction(closeItemAction, withProposal("agent", []), answer)).ok, false);
    });

    it("is closed for a person on the web page, who is named to PowerLoom as the actor", async () => {
      const sent: CloseItemRequest[] = [];
      const actors: (string | undefined)[] = [];

      assert.equal((await runAction(closeItemAction, withProposal("human", sent, actors), answer)).ok, true);
      assert.deepEqual([sent.length, actors], [1, ["human"]]);
    });
  });

  describe("the task that approves building an unpushed branch", () => {
    function withItem(actor: string, data: object | null, sent: CloseItemRequest[]): ActionContext {
      const chain = { from: () => chain, where: async () => [{ data }] };

      return { ...recording(sent), actor, db: { select: () => chain } } as unknown as ActionContext;
    }

    const approval = { accessRequest: { kind: "localStack", resource: "build of unpushed api@aaaaaaaaaaaa" } };
    const close = { itemId: "HT-7-001", adoId: 7, decision: "done" as const, answers: { decision: "Approve" } };

    it("is refused to a chat or MCP assistant, and nothing is sent", async () => {
      const sent: CloseItemRequest[] = [];

      const closed = await runAction(closeItemAction, withItem("chat:claude", approval, sent), close);

      assert.equal(closed.ok, false);
      assert.match(closed.ok ? "" : closed.error, /only a person can close it, on the web page/);
      assert.deepEqual(sent, []);
    });

    it("is closed as usual for a person on the web page, and any other item by an assistant", async () => {
      const sent: CloseItemRequest[] = [];

      assert.equal((await runAction(closeItemAction, withItem("human", approval, sent), close)).ok, true);
      assert.equal((await runAction(closeItemAction, withItem("chat:claude", { accessRequest: { kind: "sql", resource: "build of unpushed" } }, sent), close)).ok, true);
      assert.equal((await runAction(closeItemAction, withItem("chat:claude", null, sent), close)).ok, true);
      assert.equal(sent.length, 3);
    });
  });

  describe("a flow's question whether its agent may call a worker", () => {
    function withQuestion(actor: string, sent: CloseItemRequest[]): ActionContext {
      const data = { workerApproval: { executionId: "FX-1", nodeId: "lead", workerId: "reviewer" } };
      const chain = { from: () => chain, where: async () => [{ data }] };

      return { ...recording(sent), actor, db: { select: () => chain } } as unknown as ActionContext;
    }

    const approve = { itemId: "Q-7-001", adoId: 7, decision: "answer" as const, answers: { decision: "Approve" } };

    it("is refused to an agent or a chat, for an approval and a dismissal alike, and nothing is sent", async () => {
      const sent: CloseItemRequest[] = [];

      for (const request of [approve, { ...approve, decision: "dismiss" as const, answers: {} }]) {
        const closed = await runAction(closeItemAction, withQuestion("chat:claude", sent), request);

        assert.equal(closed.ok, false);
        assert.match(closed.ok ? "" : closed.error, /only a person can answer or dismiss it/);
      }

      assert.equal((await runAction(closeItemAction, withQuestion("agent", sent), approve)).ok, false);
      assert.deepEqual(sent, []);
    });

    it("is answered by a person on its page", async () => {
      const sent: CloseItemRequest[] = [];

      assert.equal((await runAction(closeItemAction, withQuestion("human", sent), approve)).ok, true);
      assert.equal(sent.length, 1);
    });
  });
});
