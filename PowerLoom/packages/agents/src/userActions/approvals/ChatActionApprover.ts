import type { ActionApprovalMark } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { commitRunOutputs } from "../../outputs/commitRunOutputs";
import { idsOf } from "../../taskCreation/commitCreatedTasks";
import type { ActionApprovalRecord } from "../models/ActionApprovalRecord";
import type { ApprovalCall } from "../models/ApprovalCall";
import type { ApprovalRequester } from "../models/ApprovalRequester";
import { chatApprovalItem } from "./chatApprovalItem";
import { QuestionApprover } from "./QuestionApprover";

/** How a chat whose client can't show a question asks its person: an open item of the vault, answered in PowerLoom before the
 *  same session makes the call again. A rejection is told once; a later call asks again. */
export class ChatActionApprover extends QuestionApprover {
  constructor(db: PowerLoomDb, powerloomUrl: string, requester: ApprovalRequester) {
    super(db, powerloomUrl, requester);
  }

  protected async writeQuestion(call: ApprovalCall, mark: ActionApprovalMark): Promise<string | null> {
    const output = { kind: "items", payload: { executionId: null, items: [chatApprovalItem(call, mark)] } };
    const [id] = idsOf(await commitRunOutputs(this.powerloomUrl, 0, null, [output]));

    return id ?? null;
  }

  protected waitingMessage({ action }: ApprovalCall, questionId: string): string {
    return `${action.name} didn't run yet: it needs your yes, and this chat can't ask you. Answer ${questionId} in PowerLoom (Approve or Reject), then call ${action.name} again with the same input.`;
  }

  protected async rejectionOf({ action }: ApprovalCall, { questionId, isUsed }: ActionApprovalRecord): Promise<string | null> {
    const isNews = !isUsed && (await this.useAnswer(questionId));

    return isNews ? `${action.name} didn't run: you rejected this call in ${questionId}.` : null;
  }
}
