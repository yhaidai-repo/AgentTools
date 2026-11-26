import type { ActionCallContext, InvokeMessage, InvokeResultMessage, Outcome } from "@powerloom/action-sdk/protocol";
import type { InvokeGuard } from "./InvokeGuard";
import type { ActionHost } from "./models/ActionHost";
import type { Redactor } from "./Redactor";
import { within } from "./within";

export class DeclaredCalls {
  private readonly cancellation = new AbortController();
  private readonly invoking = new Set<InvokeMessage>();
  private readonly answers: Promise<void>[] = [];
  private cutOff: string[] = [];
  private closed = false;

  constructor(
    private readonly host: ActionHost,
    private readonly context: ActionCallContext,
    private readonly guard: InvokeGuard,
    private readonly redactor: Redactor,
  ) {}

  /** The actions that were still running when the call was closed. */
  get interrupted(): string[] {
    return this.cutOff;
  }

  start(request: InvokeMessage, reply: (answer: InvokeResultMessage) => void): void {
    // Lines already read can still arrive after the call is over; nothing may start then.
    if (this.closed) {
      return;
    }

    this.answers.push(this.outcomeOf(request).then((outcome) => reply({ type: "invokeResult", id: request.id, outcome })));
  }

  /** Waits for the actions already started, so none still runs when the call is reported done. */
  async settled(): Promise<void> {
    await Promise.all(this.answers);
  }

  /** Takes no further request, tells the running actions at once to stop and gives them a short while to end. */
  async close(graceMilliseconds: number): Promise<void> {
    this.closed = true;
    this.cutOff = [...this.invoking].map((request) => request.action);

    if (this.cutOff.length > 0) {
      this.cancellation.abort();
    }

    await within(graceMilliseconds, this.settled(), undefined);
  }

  private async outcomeOf(request: InvokeMessage): Promise<Outcome<unknown>> {
    try {
      const refusal = this.guard.refusalOf(request);

      if (refusal !== null) {
        return { ok: false, error: refusal };
      }

      return await this.invoke(request);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);

      return { ok: false, error: this.redactor.text(`"${request.action}" failed: ${reason}`) };
    }
  }

  private async invoke(request: InvokeMessage): Promise<Outcome<unknown>> {
    this.invoking.add(request);

    try {
      const outcome = await this.host.invoke(request.action, request.input, this.context, this.cancellation.signal);

      // An outcome JSON can't carry has to fail here, not while it is sent to the script.
      return JSON.parse(JSON.stringify(outcome)) as Outcome<unknown>;
    } finally {
      this.invoking.delete(request);
    }
  }
}
