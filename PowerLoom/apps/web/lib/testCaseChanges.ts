import type { RegressionRequest } from "@/models/RegressionRequest";
import type { TestCaseChangeRequest } from "@/models/TestCaseChangeRequest";
import type { TestCaseRetirementRequest } from "@/models/TestCaseRetirementRequest";

export const AUTOTEST_AGENT = "autotest";
export const APPROVE_REASON = "approved on the Test cases tab";

// No PBI: the suite repo is the repo the agent reads.
export function regressionTaskInputOf(vault: string, request: RegressionRequest) {
  return {
    vault,
    type: "test",
    title: `Regression: ${request.repo} ${request.features.join(", ")}`.slice(0, 120),
    description: `Replay the saved Active test cases of ${request.features.join(", ")} in ${request.repo}.`,
    repos: [request.repo],
    testSuite: { mode: "regression", repo: request.repo, features: request.features, notes: [], build: "" },
  };
}

export function approveInputOf(vault: string, request: TestCaseChangeRequest) {
  return { vault, repo: request.repo, id: request.id, activate: true, changeReason: APPROVE_REASON };
}

export function retireInputOf(vault: string, request: TestCaseRetirementRequest) {
  return { vault, repo: request.repo, id: request.id, reason: request.reason };
}

export function regressionStartedMessage(request: RegressionRequest): string {
  return `Regression of ${request.features.length === 1 ? request.features[0] : `${request.features.length} features`} started.`;
}
