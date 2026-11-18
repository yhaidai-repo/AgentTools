/** The promise's value, or null when it isn't there within `ms`; the promise itself is left to go on. */
export async function waitUpTo<T>(work: Promise<T>, ms: number): Promise<T | null> {
  if (!Number.isFinite(ms)) {
    return work;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
    timer.unref();
  });

  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}
