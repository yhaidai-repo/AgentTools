import type { TestCaseChangeRequest } from "./TestCaseChangeRequest";

export interface TestCaseRetirementRequest extends TestCaseChangeRequest {
  reason: string;
}
