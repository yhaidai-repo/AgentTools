// What the API takes to add rules to one code rules note (POST /api/vaults/{vault}/code-rules/append): the repo's, or the vault's global one.
export interface AppendCodeRulesBody {
  scope: "repo" | "global";
  repo: string | null;
  rules: {
    kind: string;
    rule: string;
    appliesTo: string;
    reason: string;
    category: string;
    categoryReason: string | null;
    example: { language: string; do: string; dont: string | null } | null;
    source: string;
    sourceText: string;
    identity: string;
  }[];
}
