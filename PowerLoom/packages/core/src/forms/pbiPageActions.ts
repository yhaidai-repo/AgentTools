import { closePbiAction } from "../actions/closePbiAction";
import { deletePbiAction } from "../actions/deletePbiAction";
import { loadConfluencePageAction } from "../actions/loadConfluencePageAction";
import { planPbisAction } from "../actions/planPbisAction";
import { preparePbisAction } from "../actions/preparePbisAction";
import { removeConfluenceLinkAction } from "../actions/removeConfluenceLinkAction";
import { reopenPbiAction } from "../actions/reopenPbiAction";
import { runAction } from "../actions/runAction";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { ActionMessage } from "../models/ActionMessage";

type StartedPbis = { message: string; skipped: string[] };

// The PBI page's Prepare (user decision 2026-10-06: the Backlog's actions on the PBI too).
export function preparePbiMessage(context: ActionContext, adoId: number): Promise<ActionMessage> {
  return startedMessage(preparePbisAction, context, adoId);
}

export function planPbiMessage(context: ActionContext, adoId: number): Promise<ActionMessage> {
  return startedMessage(planPbisAction, context, adoId);
}

// The PBI page's Close and Reopen.
export async function closePbiMessage(context: ActionContext, adoId: number): Promise<ActionMessage> {
  const closed = await runAction(closePbiAction, context, { adoId });

  return closed.ok ? { ok: true, message: closed.value.message } : { ok: false, message: closed.error };
}

export async function reopenPbiMessage(context: ActionContext, adoId: number): Promise<ActionMessage> {
  const reopened = await runAction(reopenPbiAction, context, { adoId });

  return reopened.ok ? { ok: true, message: reopened.value.message } : { ok: false, message: reopened.error };
}

// Deletes in PowerLoom only, through PowerLoom (it removes the PBI's notes too). Refused while an agent runs on it.
export async function deletePbiMessage(context: ActionContext, adoId: number): Promise<ActionMessage> {
  const deleted = await runAction(deletePbiAction, context, { adoId });

  return deleted.ok ? { ok: true, message: `PBI-${adoId} deleted.` } : { ok: false, message: deleted.error };
}

// "Load from Confluence" for a linked page whose content is missing: PowerLoom holds the token, so it fetches the page;
// it also closes the task asking for the content, and a failure becomes (or stays) that task with the reason.
export async function loadConfluenceMessage(context: ActionContext, adoId: number, url: string): Promise<ActionMessage> {
  const loading = await runAction(loadConfluencePageAction, context, { adoId, url });

  return loading.ok ? { ok: true, message: "Loading from Confluence; reload in a few seconds." } : { ok: false, message: loading.error };
}

export async function removeConfluenceLink(context: ActionContext, adoId: number, url: string): Promise<ActionMessage> {
  const removed = await runAction(removeConfluenceLinkAction, context, { adoId, url });

  return removed.ok ? { ok: true, message: "Link removed." } : { ok: false, message: removed.error };
}

async function startedMessage(command: Action<{ adoIds: number[] }, StartedPbis>, context: ActionContext, adoId: number): Promise<ActionMessage> {
  const started = await runAction(command, context, { adoIds: [adoId] });

  return started.ok ? { ok: true, message: [started.value.message, ...started.value.skipped].join(" ") } : { ok: false, message: started.error };
}
