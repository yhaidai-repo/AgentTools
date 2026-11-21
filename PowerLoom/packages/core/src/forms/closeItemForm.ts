import { localItem } from "@powerloom/db";
import { and, eq } from "drizzle-orm";
import { closeItemCommand } from "../commands/closeItemCommand";
import { runCommand } from "../commands/runCommand";
import { submitFindingCommand } from "../commands/submitFindingCommand";
import { linkedUrlOf } from "../humanItems";
import { itemOfPbi } from "../itemScope";
import type { ActionMessage } from "../models/ActionMessage";
import type { CloseDecision, CloseItemRequest } from "../models/CloseItemRequest";
import type { CommandContext } from "../models/CommandContext";
import type { SubmitFindingRequest } from "../models/SubmitFindingRequest";
import { formAdoId, formLines, formText, readUploads } from "./formFields";
import { answersForDecision } from "./humanTaskAnswers";

type UploadedFiles = Awaited<ReturnType<typeof readUploads>>;

// Answer / dismiss a question or finding, finish / cancel a human task. Attached files (several, chosen, pasted or dropped)
// are stored first, and only if the item can be closed (PowerLoom's dry run).
export async function closeItemFromForm(context: CommandContext, form: FormData): Promise<ActionMessage> {
  const files = await readUploads(form, "file");
  const [item] = await context.db.select().from(localItem).where(and(eq(localItem.id, String(form.get("itemId"))), itemOfPbi(formAdoId(form))));
  const request = readCloseRequest(form, files.length > 0, item?.kind);
  const checked = item ? await context.powerloom.closeItem({ ...request, answers: answersForDecision(item, form, request.decision) }, true, context.actor) : { ok: false as const, error: `${request.itemId} is not an item of this PBI.` };

  if (!item || !checked.ok) {
    return { ok: false, message: checked.ok ? "Unknown item." : checked.error };
  }

  const uploadProblem = files.length > 0 ? await storeItemFiles(context, files, request, linkedUrlOf(item)) : null;

  if (uploadProblem) {
    return { ok: false, message: uploadProblem };
  }

  const closed = await runCommand(closeItemCommand, context, { ...request, comment: null, answers: answersForDecision(item, form, request.decision) });

  return closed.ok ? { ok: true, message: `${request.itemId} ${closed.value.status}.` } : { ok: false, message: closed.error };
}

// "Submit to vault": PowerLoom adds the record to the project's register and closes the finding.
export async function submitFindingFromForm(context: CommandContext, form: FormData): Promise<ActionMessage> {
  const request = readSubmitRequest(form);
  const submitted = await runCommand(submitFindingCommand, context, request);

  if (!submitted.ok) {
    return { ok: false, message: submitted.error };
  }

  return { ok: true, message: `${request.itemId} is on its way to the ${request.project} register; reload in a moment for its id.` };
}

// An item of a PBI stores its files on the PBI; an item without one keeps them on itself.
async function storeItemFiles(context: CommandContext, files: UploadedFiles, request: CloseItemRequest, sourceUrl: string | null): Promise<string | null> {
  const stored = request.adoId === null
    ? await context.powerloom.attachToTask(request.itemId, files)
    : await context.powerloom.attachToPbi(request.adoId, files, { itemId: request.itemId, sourceUrl });

  return stored.ok ? null : stored.error;
}

// A form with a buttons field has no decision buttons of its own to click for the main outcome: the click on the field's button
// submits it, and the item closes the way its kind closes when answered.
const DEFAULT_DECISIONS: Record<string, CloseDecision> = { question: "answer", finding: "answer", human: "done" };

function readCloseRequest(form: FormData, hasAttachment: boolean, kind: string | undefined): CloseItemRequest {
  return {
    itemId: String(form.get("itemId")),
    adoId: formAdoId(form),
    decision: (formText(form, "decision") ?? DEFAULT_DECISIONS[kind ?? ""] ?? "answer") as CloseDecision,
    resolution: formText(form, "resolution"),
    hasAttachment,
  };
}

function readSubmitRequest(form: FormData): SubmitFindingRequest {
  return {
    itemId: String(form.get("itemId")),
    adoId: formAdoId(form),
    type: String(form.get("type")) as SubmitFindingRequest["type"],
    project: formText(form, "project") ?? "",
    title: formText(form, "title"),
    text: formText(form, "text"),
    impact: formText(form, "impact"),
    action: formText(form, "action"),
    evidence: formLines(form, "evidence"),
    default: formLines(form, "default"),
    options: formLines(form, "options"),
  };
}
