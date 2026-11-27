import type { TestContext } from "node:test";
import type { SentRequest } from "./models/SentRequest";

/**
 * PowerLoom's API for a test of a run's action calls: records every request, numbers the items a run commits Q-7-001, …,
 * takes each approval's use step once and answers a register write. Restored when the test ends.
 */
export function fakeRunPowerLoom(test: TestContext) {
  const sent: SentRequest[] = [];
  const used = new Set<string>();
  const items: Record<string, any>[] = [];
  const outputs = (body: any) => {
    if (body.stepKey?.startsWith("action-approval-use:")) {
      const replayed = used.has(body.stepKey);

      used.add(body.stepKey);

      return { replayed, results: [{ ids: [], created: [] }], lines: [] };
    }

    const ids = body.outputs[0].payload.items.map((item: Record<string, any>) => `Q-7-00${items.push(item)}`);

    return { replayed: false, results: [{ ids, created: ids.map(() => true) }], lines: ids };
  };

  test.mock.method(globalThis, "fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    const body = (await request.json()) as any;

    sent.push({ path, body, authorization: request.headers.get("authorization") });

    return Response.json(path.endsWith("/outputs") ? outputs(body) : { id: "KI-001", path: "pos/pos-known-issues.md", status: "resolved" });
  });

  return { sent, items, used };
}
