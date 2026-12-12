import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActionContext } from "../models/ActionContext";
import { closePbiMessage, deletePbiMessage, loadConfluenceMessage, preparePbiMessage, removeConfluenceLink } from "./pbiPageActions";

function contextOf(powerloom: Record<string, unknown>): ActionContext {
  return { actor: "human", db: null, powerloom } as unknown as ActionContext;
}

describe("preparePbiMessage", () => {
  it("joins the message and the lines of the PBIs that were skipped", async () => {
    const context = contextOf({ preparePbis: async () => ({ ok: true, value: { queued: [], closed: [7], unknown: [] } }) });

    const prepared = await preparePbiMessage(context, 7);

    assert.deepEqual(prepared, { ok: true, message: "0 PBI(s) queued: notes written and a refinement task each. PBI-7 is closed: reopen it first." });
  });
});

describe("deletePbiMessage", () => {
  it("maps a refusal to a message that is not ok", async () => {
    const context = contextOf({ deletePbi: async () => ({ ok: false, error: "Run 3 is working on PBI-7." }) });

    const deleted = await deletePbiMessage(context, 7);

    assert.deepEqual(deleted, { ok: false, message: "Run 3 is working on PBI-7." });
  });

  it("says which PBI went", async () => {
    const context = contextOf({ deletePbi: async () => ({ ok: true, value: "Title" }) });

    assert.deepEqual(await deletePbiMessage(context, 7), { ok: true, message: "PBI-7 deleted." });
  });
});

describe("closePbiMessage", () => {
  it("answers PowerLoom's own line", async () => {
    const context = contextOf({ closePbi: async () => ({ ok: true, value: "PBI-7 closed." }) });

    assert.deepEqual(await closePbiMessage(context, 7), { ok: true, message: "PBI-7 closed." });
  });
});

describe("loadConfluenceMessage and removeConfluenceLink", () => {
  it("say what happened, and why not", async () => {
    const accepted = contextOf({ loadConfluencePage: async () => ({ ok: true, value: undefined }), removeConfluenceLink: async () => ({ ok: true, value: [] }) });
    const refused = contextOf({ removeConfluenceLink: async () => ({ ok: false, error: "No such link." }) });

    assert.deepEqual(await loadConfluenceMessage(accepted, 7, "https://x/1"), { ok: true, message: "Loading from Confluence; reload in a few seconds." });
    assert.deepEqual(await removeConfluenceLink(accepted, 7, "https://x/1"), { ok: true, message: "Link removed." });
    assert.deepEqual(await removeConfluenceLink(refused, 7, "https://x/1"), { ok: false, message: "No such link." });
  });
});
