import assert from "node:assert/strict";
import { it } from "node:test";
import { commitBugs } from "./commitBugs";
import type { BugDraft } from "./models/BugDraft";

const bug: BugDraft = { title: "one", criterion: "Synthetic", case: "Synthetic", steps: ["Synthetic"], expected: "Synthetic", actual: "Synthetic", evidence: [], artifacts: [], suspectedCause: null, priority: 2 };

// PowerLoom reads from the reporting task whether a flow execution found the bug (then no trigger fires and no batch forms).
it("sends the task the run works on with each bug it reports", async () => {
  const sent: Record<string, unknown>[] = [];
  const fetcher = (async (_url: string, options: RequestInit) => {
    sent.push(JSON.parse(options.body as string));

    return new Response(JSON.stringify({ adoId: 40001 }));
  }) as typeof fetch;

  await commitBugs("http://synthetic", 7, [bug], "TT-7-001", fetcher);

  assert.equal(sent[0].reportingTaskId, "TT-7-001");
  assert.equal(sent[0].parent, "7");
});
