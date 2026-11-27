import type { CodeRuleExample } from "../models/CodeRuleExample";
import type { CodeRuleExampleInput } from "./codeRuleInputs";

// The example a command's input carries, as the model that has a null Don't when there is none; nothing when the input has none.
export function codeRuleExampleOf(example: CodeRuleExampleInput | undefined): { example?: CodeRuleExample } {
  return example ? { example: { language: example.language, do: example.do, dont: example.dont ?? null } } : {};
}
