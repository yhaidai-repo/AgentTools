import type { CallMessage } from "./models/CallMessage.ts";
import type { InvokeResultMessage } from "./models/InvokeResultMessage.ts";
import type { Outcome } from "./models/Outcome.ts";

const HOST_GONE: Outcome<unknown> = { ok: false, error: "PowerLoom closed the connection before it answered." };

export class ScriptChannel {
  private readonly unanswered = new Map<number, (outcome: Outcome<unknown>) => void>();
  private nonce = "";
  private lastId = 0;
  private hostGone = false;

  constructor(
    private readonly lines: AsyncIterator<string>,
    private readonly writeLine: (line: string) => void,
  ) {}

  async receiveCall(): Promise<CallMessage> {
    const first = await this.lines.next();

    if (first.done) {
      throw new Error("No call arrived: an action runs only under PowerLoom.");
    }

    const call = JSON.parse(first.value) as CallMessage;

    this.nonce = call.nonce;
    void this.receiveAnswers();

    return call;
  }

  invoke(action: string, input: unknown): Promise<Outcome<unknown>> {
    // Nothing would ever answer a call made now.
    if (this.hostGone) {
      return Promise.resolve(HOST_GONE);
    }

    const id = ++this.lastId;
    const answered = new Promise<Outcome<unknown>>((resolve) => this.unanswered.set(id, resolve));

    this.send({ type: "invoke", nonce: this.nonce, id, action, input });

    return answered;
  }

  sendResult(outcome: Outcome<unknown>): void {
    this.send({ type: "result", nonce: this.nonce, outcome });
  }

  private send(message: object): void {
    this.writeLine(JSON.stringify(message));
  }

  private async receiveAnswers(): Promise<void> {
    let next = await this.lines.next();

    while (!next.done) {
      this.deliver(JSON.parse(next.value) as InvokeResultMessage);
      next = await this.lines.next();
    }

    this.hostGone = true;
    this.unanswered.forEach((resolve) => resolve(HOST_GONE));
    this.unanswered.clear();
  }

  private deliver(answer: InvokeResultMessage): void {
    this.unanswered.get(answer.id)?.(answer.outcome);
    this.unanswered.delete(answer.id);
  }
}
