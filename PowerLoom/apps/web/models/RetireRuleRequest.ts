export interface RetireRuleRequest {
  repo: string | null;
  id: string;
  reason: string;
  replacedBy: string | null;
}
