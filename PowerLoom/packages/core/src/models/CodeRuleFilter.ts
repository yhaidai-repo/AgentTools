// What `codeRules.read` and `read_code_rules` narrow the rules by; both optional.
export interface CodeRuleFilter {
  /** A category name, compared without regard to case. */
  category?: string;
  /** A file the work touches: the rules whose "Applies to" names its folder, file or language, and the general ones. */
  path?: string;
}
