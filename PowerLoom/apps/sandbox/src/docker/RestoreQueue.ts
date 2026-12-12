import type { Outcome } from "../models/Outcome";

export const RESTORE_CANCELLED = "The restore was cancelled: its sandbox was closed or its caller went away";

// One restore at a time per packages volume: NuGet's and npm's locks live in each restore container's own /tmp, so two
// restores of the same vault's cache side by side could extract the same package at once.
export class RestoreQueue {
  private readonly tails = new Map<string, Promise<unknown>>();

  /** With a `signal`: a turn whose signal is aborted before it starts doesn't start, and the call answers a refusal as soon as the signal aborts (the turn
   *  already running winds itself down: it holds the volume's place until it has). */
  run<T>(volume: string, restore: () => Promise<T>): Promise<T>;
  run<T>(volume: string, restore: () => Promise<Outcome<T>>, signal: AbortSignal): Promise<Outcome<T>>;
  run(volume: string, restore: () => Promise<unknown>, signal?: AbortSignal): Promise<unknown> {
    const previous = this.tails.get(volume) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(() => (signal?.aborted ? { ok: false, reason: RESTORE_CANCELLED } : restore()));

    this.tails.set(volume, next);
    void next.finally(() => this.forgetIfLast(volume, next)).catch(() => undefined);

    return signal ? answerOrRefuse(next, signal) : next;
  }

  private forgetIfLast(volume: string, tail: Promise<unknown>): void {
    if (this.tails.get(volume) === tail) {
      this.tails.delete(volume);
    }
  }
}

function answerOrRefuse(turn: Promise<unknown>, signal: AbortSignal): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const refuse = () => resolve({ ok: false, reason: RESTORE_CANCELLED });

    if (signal.aborted) {
      refuse();
    }

    const detach = () => signal.removeEventListener("abort", refuse);

    signal.addEventListener("abort", refuse, { once: true });
    turn.then(
      (answer) => {
        detach();
        resolve(answer);
      },
      (error) => {
        detach();
        reject(error);
      },
    );
  });
}
