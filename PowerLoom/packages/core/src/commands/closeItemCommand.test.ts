import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CloseItemRequest } from "../models/CloseItemRequest";
import type { CommandContext } from "../models/CommandContext";
import { closeItemCommand } from "./closeItemCommand";
import { runCommand } from "./runCommand";

function recording(sent: CloseItemRequest[]): CommandContext {
  return { actor: "human", db: null, powerloom: { closeItem: async (request: CloseItemRequest) => { sent.push(request); return { ok: true, value: { status: "answered" } }; } } } as unknown as CommandContext;
}

describe("item_close", () => {
  it("takes answers per field and the comment, and sends the comment as the resolution", async () => {
    const sent: CloseItemRequest[] = [];

    const closed = await runCommand(closeItemCommand, recording(sent), { itemId: "Q-7-001", adoId: 7, decision: "answer", answers: { decision: "approve", teams: ["a"], notify: true, days: 3 }, comment: "  Ship it  " });

    assert.deepEqual(closed, { ok: true, value: { status: "answered" } });
    assert.deepEqual(sent, [{ itemId: "Q-7-001", adoId: 7, decision: "answer", resolution: "Ship it", hasAttachment: false, answers: { decision: "approve", teams: ["a"], notify: true, days: 3 } }]);
  });

  it("still closes an item without a form with the answer as the resolution", async () => {
    const sent: CloseItemRequest[] = [];

    await runCommand(closeItemCommand, recording(sent), { itemId: "Q-7-002", adoId: 7, decision: "answer", resolution: "Confirm" });

    assert.deepEqual([sent[0].resolution, sent[0].answers], ["Confirm", {}]);
  });

  it("refuses an answer value that is not a text, a list of texts, a flag or a number, and tells the agent the shape in its description", async () => {
    const refused = await runCommand(closeItemCommand, recording([]), { itemId: "Q-7-001", adoId: 7, decision: "answer", answers: { decision: { nested: 1 } } });

    assert.equal(refused.ok, false);
    assert.match(closeItemCommand.description, /`answers` as \{fieldId: value\}/);
    assert.match(closeItemCommand.description, /`comment` is the form's optional free text/);
  });

  describe("a proposal for a fact, known issue or open question", () => {
    function withProposal(actor: string, sent: CloseItemRequest[], actors: (string | undefined)[] = []): CommandContext {
      const chain = { from: () => chain, where: async () => [{ data: { fact: { project: "shop", claim: "A claim" } } }] };
      const context = recording(sent) as unknown as { powerloom: { closeItem: (request: CloseItemRequest, dryRun?: boolean, actor?: string) => Promise<unknown> } };
      const inner = context.powerloom.closeItem;

      context.powerloom.closeItem = (request, dryRun, caller) => (actors.push(caller), inner(request, dryRun, caller));

      return { ...context, actor, db: { select: () => chain } } as unknown as CommandContext;
    }

    const answer = { itemId: "Q-7-001", adoId: 7, decision: "answer" as const, answers: { decision: "Add as known issue" } };

    it("is refused to a chat or MCP assistant for every decision, pointing to register_add, and nothing is sent", async () => {
      const sent: CloseItemRequest[] = [];

      for (const request of [answer, { ...answer, answers: { decision: "Reject" } }, { ...answer, decision: "dismiss" as const, answers: {} }]) {
        const closed = await runCommand(closeItemCommand, withProposal("chat:claude", sent), request);

        assert.equal(closed.ok, false);
        assert.match(closed.ok ? "" : closed.error, /register_add/);
      }

      assert.deepEqual(sent, []);
    });

    it("is refused to an agent too", async () => {
      assert.equal((await runCommand(closeItemCommand, withProposal("agent", []), answer)).ok, false);
    });

    it("is closed for a person on the web page, who is named to PowerLoom as the actor", async () => {
      const sent: CloseItemRequest[] = [];
      const actors: (string | undefined)[] = [];

      assert.equal((await runCommand(closeItemCommand, withProposal("human", sent, actors), answer)).ok, true);
      assert.deepEqual([sent.length, actors], [1, ["human"]]);
    });
  });

  describe("the task that approves building an unpushed branch", () => {
    function withItem(actor: string, data: object | null, sent: CloseItemRequest[]): CommandContext {
      const chain = { from: () => chain, where: async () => [{ data }] };

      return { ...recording(sent), actor, db: { select: () => chain } } as unknown as CommandContext;
    }

    const approval = { accessRequest: { kind: "localStack", resource: "build of unpushed api@aaaaaaaaaaaa" } };
    const close = { itemId: "HT-7-001", adoId: 7, decision: "done" as const, answers: { decision: "Approve" } };

    it("is refused to a chat or MCP assistant, and nothing is sent", async () => {
      const sent: CloseItemRequest[] = [];

      const closed = await runCommand(closeItemCommand, withItem("chat:claude", approval, sent), close);

      assert.equal(closed.ok, false);
      assert.match(closed.ok ? "" : closed.error, /only a person can close it, on the web page/);
      assert.deepEqual(sent, []);
    });

    it("is closed as usual for a person on the web page, and any other item by an assistant", async () => {
      const sent: CloseItemRequest[] = [];

      assert.equal((await runCommand(closeItemCommand, withItem("human", approval, sent), close)).ok, true);
      assert.equal((await runCommand(closeItemCommand, withItem("chat:claude", { accessRequest: { kind: "sql", resource: "build of unpushed" } }, sent), close)).ok, true);
      assert.equal((await runCommand(closeItemCommand, withItem("chat:claude", null, sent), close)).ok, true);
      assert.equal(sent.length, 3);
    });
  });

  describe("a flow's question whether its agent may call a worker", () => {
    function withQuestion(actor: string, sent: CloseItemRequest[]): CommandContext {
      const data = { workerApproval: { executionId: "FX-1", nodeId: "lead", workerId: "reviewer" } };
      const chain = { from: () => chain, where: async () => [{ data }] };

      return { ...recording(sent), actor, db: { select: () => chain } } as unknown as CommandContext;
    }

    const approve = { itemId: "Q-7-001", adoId: 7, decision: "answer" as const, answers: { decision: "Approve" } };

    it("is refused to an agent or a chat, for an approval and a dismissal alike, and nothing is sent", async () => {
      const sent: CloseItemRequest[] = [];

      for (const request of [approve, { ...approve, decision: "dismiss" as const, answers: {} }]) {
        const closed = await runCommand(closeItemCommand, withQuestion("chat:claude", sent), request);

        assert.equal(closed.ok, false);
        assert.match(closed.ok ? "" : closed.error, /only a person can answer or dismiss it/);
      }

      assert.equal((await runCommand(closeItemCommand, withQuestion("agent", sent), approve)).ok, false);
      assert.deepEqual(sent, []);
    });

    it("is answered by a person on its page", async () => {
      const sent: CloseItemRequest[] = [];

      assert.equal((await runCommand(closeItemCommand, withQuestion("human", sent), approve)).ok, true);
      assert.equal(sent.length, 1);
    });
  });
});
