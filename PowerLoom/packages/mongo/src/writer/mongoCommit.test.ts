import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { commitProblem } from "./mongoCommit";

function labelled(message: string, ...labels: string[]): Error {
  return Object.assign(new Error(message), { hasErrorLabel: (label: string) => labels.includes(label) });
}

describe("commitProblem", () => {
  it("is null when the commit went through", async () => {
    assert.equal(await commitProblem({ commitTransaction: async () => undefined }), null);
  });

  it("says the result is UNKNOWN, and to look before running again, when the commit did not finish", async () => {
    for (const error of [new Error("connection 4 closed"), labelled("commit timed out", "UnknownTransactionCommitResult"), labelled("network", "TransientTransactionError", "UnknownTransactionCommitResult")]) {
      const text = await commitProblem({ commitTransaction: async () => { throw error; } });

      assert.match(text ?? "", /result is UNKNOWN/);
      assert.match(text ?? "", /mongo_find first/);
      assert.equal((text ?? "").includes("Nothing was changed"), false);
    }
  });

  it("says nothing was changed only for a transaction the server aborted", async () => {
    const text = await commitProblem({ commitTransaction: async () => { throw labelled("WriteConflict", "TransientTransactionError"); } });

    assert.match(text ?? "", /aborted by the server and nothing was changed \(WriteConflict\)/);
  });
});
