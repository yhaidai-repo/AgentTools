import type { PowerLoomDb } from "@powerloom/db";

/** A test database whose every `select` chain answers the next of `answers`, whatever the chain asks for. */
export function fakeDb(answers: unknown[][]): PowerLoomDb {
  let next = 0;
  const chain: Record<string, unknown> = {};

  for (const step of ["from", "where", "orderBy", "limit", "leftJoin"]) {
    chain[step] = () => chain;
  }

  chain.then = (resolve: (rows: unknown[]) => void) => resolve(answers[next++] ?? []);

  return { select: () => chain } as unknown as PowerLoomDb;
}
