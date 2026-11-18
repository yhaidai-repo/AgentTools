/** Waits for a sub-run, but never longer than its deadline: then it is told to stop and null is returned. */
export async function settleWithin<T>(work: Promise<T>, deadlineMs: number, stop: AbortController): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      stop.abort("agent session timed out");
      resolve(null);
    }, deadlineMs);
    // The deadline alone never keeps a process alive.
    timer.unref();
  });

  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}
