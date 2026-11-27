import type { Action, ActionApprovalMark, Outcome, PersonApprover, PersonsYes } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { inTurns } from "../../inTurns";
import type { ActionApprovalRecord } from "../models/ActionApprovalRecord";
import type { ApprovalCall } from "../models/ApprovalCall";
import type { ApprovalRequester } from "../models/ApprovalRequester";
import { askedInputProblem } from "./approvalTexts";
import { useApprovalAnswer } from "./approvalUse";
import { inputHashOf } from "./inputHash";
import { readActionApprovals } from "./readActionApprovals";

/**
 * A person's yes asked as a question in PowerLoom, answered on its page. An approval allows one call: the same build of
 * the same action of the same vault with the same input, by the one who asked. It is taken when that call starts. Calls
 * made together take turns, so one call is asked once.
 */
export abstract class QuestionApprover implements PersonApprover {
  private readonly inTurn = inTurns();

  protected constructor(
    protected readonly db: PowerLoomDb,
    protected readonly powerloomUrl: string,
    protected readonly requester: ApprovalRequester,
  ) {}

  askToRun(action: Action<unknown, unknown>, input: unknown): Promise<Outcome<PersonsYes>> {
    return this.inTurn(() => this.decide({ action, input, inputHash: inputHashOf(input) }));
  }

  /** Writes the question about the call; its id, null when nobody was asked. */
  protected abstract writeQuestion(call: ApprovalCall, mark: ActionApprovalMark): Promise<string | null>;

  /** Why the call doesn't run while its question is open. */
  protected abstract waitingMessage(call: ApprovalCall, questionId: string): string;

  /** Why a rejected call doesn't run, or null when that rejection was told already and the person is asked again. */
  protected abstract rejectionOf(call: ApprovalCall, record: ActionApprovalRecord): Promise<string | null>;

  /** A call waits for this question. */
  protected holdFor(_questionId: string): void {}

  /** This question's answer was taken: nothing waits for it any more. */
  protected releaseFrom(_questionId: string): void {}

  /** Takes the question's answer for one use; false when an earlier call took it. */
  protected useAnswer(questionId: string): Promise<boolean> {
    return useApprovalAnswer(this.powerloomUrl, questionId);
  }

  private async decide(call: ApprovalCall): Promise<Outcome<PersonsYes>> {
    const [latest] = await readActionApprovals(this.db, this.requester, call);

    if (latest?.decision === "open") {
      return this.waitingOn(call, latest.questionId);
    }

    if (latest?.decision === "approved" && !latest.isUsed) {
      return { ok: true, value: this.yesOf(call, latest.questionId) };
    }

    const rejection = latest?.decision === "rejected" ? await this.rejectionOf(call, latest) : null;

    return rejection === null ? this.ask(call) : refused(rejection);
  }

  private yesOf({ action }: ApprovalCall, questionId: string): PersonsYes {
    return {
      take: async () => {
        if (!(await this.useAnswer(questionId))) {
          return refused(`${action.name} didn't run: another call used the yes of ${questionId}. Call it again to ask anew.`);
        }

        this.releaseFrom(questionId);

        return { ok: true, value: undefined };
      },
    };
  }

  private async ask(call: ApprovalCall): Promise<Outcome<PersonsYes>> {
    const problem = askedInputProblem(call);

    if (problem !== null) {
      return refused(problem);
    }

    const questionId = await this.writeQuestion(call, this.markOf(call));

    return questionId === null ? refused(`${call.action.name} didn't run: nobody could be asked, because the flow run is cancelled.`) : this.waitingOn(call, questionId);
  }

  private waitingOn(call: ApprovalCall, questionId: string): Outcome<never> {
    this.holdFor(questionId);

    return refused(this.waitingMessage(call, questionId));
  }

  private markOf({ action, input, inputHash }: ApprovalCall): ActionApprovalMark {
    const { actor, vault, taskId, chatSessionId } = this.requester;

    return { action: action.name, vault, buildKey: action.buildKey ?? "", inputHash, requester: actor, ...(taskId ? { taskId } : {}), ...(chatSessionId ? { chatSessionId } : {}), input };
  }
}

function refused(error: string): Outcome<never> {
  return { ok: false, error };
}
