// Docker's own client has no time limit per call, and a call that never answers would hold its caller for good.
export const DOCKER_CALL_MS = 60_000;

/** `call`'s answer, or an error once `ms` have passed. The call itself isn't cancelled: only the wait for it ends. */
export function withinDeadline<T>(call: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} didn't answer within ${ms} ms`)), ms);

    call.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
