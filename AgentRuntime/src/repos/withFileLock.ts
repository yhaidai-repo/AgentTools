import { mkdir, rename, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const RETRY_MS = 50;
const MAX_TRIES = 600;
// A lock older than this was left by a process that died. The wait is longer (600 tries of 50 ms), so the first call after a
// crash gets through instead of failing.
const STALE_MS = 20_000;

/** Runs `action` while holding a lock only one process at a time can take: a folder made at `path`, which exists or does not.
 *  Another process (the agent-runner and the mcp server both run a repo cache on one volume) waits for it; a lock left by a
 *  process that died is taken over after twenty seconds. */
export async function withFileLock<T>(path: string, action: () => Promise<T>): Promise<T> {
  await takeLock(path);

  try {
    return await action();
  } finally {
    await rm(path, { recursive: true, force: true });
  }
}

async function takeLock(path: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await tryToTake(path, MAX_TRIES);
}

async function tryToTake(path: string, triesLeft: number): Promise<void> {
  if (triesLeft === 0) {
    throw new Error(`The lock ${path} stayed taken; another process holds it.`);
  }

  if (await tryMake(path)) {
    return;
  }

  await takeOverIfStale(path);
  await sleep(RETRY_MS);
  await tryToTake(path, triesLeft - 1);
}

async function tryMake(path: string): Promise<boolean> {
  try {
    await mkdir(path);

    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      return false;
    }

    throw error;
  }
}

// The folder is moved aside by one rename, which only one process can win, and removed only if it was the stale one: a lock a
// live process made in the meantime is moved back.
async function takeOverIfStale(path: string): Promise<void> {
  if (!(await isStale(path))) {
    return;
  }

  const aside = `${path}.stale-${process.pid}-${Date.now()}`;

  if (!(await moved(path, aside))) {
    return;
  }

  if (await isStale(aside)) {
    await rm(aside, { recursive: true, force: true });

    return;
  }

  await moved(aside, path);
}

async function isStale(path: string): Promise<boolean> {
  const info = await stat(path).catch(() => null);

  return info !== null && Date.now() - info.mtimeMs > STALE_MS;
}

async function moved(from: string, to: string): Promise<boolean> {
  return rename(from, to).then(() => true, () => false);
}
