import type { WorkerApprovalRequest } from "./models/WorkerApprovalRequest";

// The approval questions one run waits for: those open when it began and those it asks, at most one per worker.
export class WorkerApprovalDesk {
  private readonly asked = new Map<string, Promise<string | null>>();
  private readonly waiting: Set<string>;

  constructor(openQuestionIds: string[], private readonly ask: (request: WorkerApprovalRequest) => Promise<string | null>) {
    this.waiting = new Set(openQuestionIds);
  }

  /** The question that asks about the worker; calls made together or later get the same one. Null: nobody was asked. */
  request(request: WorkerApprovalRequest): Promise<string | null> {
    const earlier = this.asked.get(request.workerId);

    if (earlier) {
      return earlier;
    }

    const question = this.askAndWait(request);

    this.asked.set(request.workerId, question);

    return question;
  }

  waits(): string[] {
    return [...this.waiting];
  }

  // A question that could not be written is forgotten, so a later call asks again.
  private async askAndWait(request: WorkerApprovalRequest): Promise<string | null> {
    try {
      return this.waitFor(await this.ask(request));
    } catch (error) {
      this.asked.delete(request.workerId);
      throw error;
    }
  }

  private waitFor(questionId: string | null): string | null {
    if (questionId !== null) {
      this.waiting.add(questionId);
    }

    return questionId;
  }
}
