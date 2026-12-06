import type { TestSuiteWorkPort } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { powerloomFailure } from "./powerloomFailure";

// The API's bodies name every field, so what a command leaves out is sent as null.
export function testSuiteWorkPort(powerloom: PowerLoomClient): TestSuiteWorkPort {
  return {
    async addTestCase(vault, testCase) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/test-cases/add", {
        params: { path: { vault } },
        body: { ...testCase, featureNotes: testCase.featureNotes ?? null, data: testCase.data ?? null, draft: testCase.draft ?? null, origin: testCase.origin ?? null },
      });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async updateTestCase(vault, change) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/test-cases/update", {
        params: { path: { vault } },
        body: { ...change, title: change.title ?? null, criterion: change.criterion ?? null, source: change.source ?? null, steps: change.steps ?? null, data: change.data ?? null, expected: change.expected ?? null, activate: change.activate ?? null, basedOn: change.basedOn ?? null, byAgent: change.byAgent ?? null },
      });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async retireTestCase(vault, retirement) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/test-cases/retire", {
        params: { path: { vault } },
        body: { ...retirement, replacedBy: retirement.replacedBy ?? null, byAgent: retirement.byAgent ?? null },
      });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
  };
}
