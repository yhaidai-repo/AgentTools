import type { TestContext } from "node:test";

type Row = Record<string, any>;

/** PowerLoom's run outputs endpoint for a test: records what is sent and numbers the created items Q-12-001, Q-12-002, …;
 *  none when `isCancelled`, as for a cancelled execution. Restored when the test ends. */
export function fakeOutputsApi(test: TestContext, isCancelled = false): Row[] {
  const sent: Row[] = [];
  const answer = async (request: Request) => {
    sent.push(await request.json() as Row);

    const ids = isCancelled ? [] : [`Q-12-00${sent.length}`];

    return new Response(JSON.stringify({ replayed: false, results: [{ ids, created: ids.map(() => true) }], lines: ids }), { status: 200, headers: { "content-type": "application/json" } });
  };

  test.mock.method(globalThis, "fetch", answer);

  return sent;
}
