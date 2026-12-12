import { withinTime } from "./withinTime";

interface Closable {
  close(): Promise<void>;
}

/** The started server, or null when the start is slower than the limit; a server that comes up after that is closed, a start that fails later is ignored. */
export async function startOrClose<T extends Closable>(start: Promise<T>, limitMs: number): Promise<T | null> {
  const server = await withinTime(start, limitMs);

  if (!server) {
    void start.then((late) => late.close().catch(() => undefined), () => undefined);
  }

  return server;
}
