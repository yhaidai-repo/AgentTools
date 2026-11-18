import { z } from "zod";
import { oneLineInput } from "./inputs";

// What the code rules commands that change a note share, described once so every tool explains it the same way.
export const codeRuleRepoInput = z.string().trim().min(1).regex(/^[A-Za-z0-9._ -]+$/, "letters, digits, spaces and . _ - only").describe("The repo of an RV-nnn rule, as its code-rules note is named; leave out for a GR-nnn (global) rule");
export const codeRuleIdInput = z.string().trim().regex(/^(RV|GR)-\d+$/, "a rule id such as RV-004 or GR-002").describe("The rule's id, e.g. RV-004 (a repo's) or GR-002 (global)");
export const codeRuleCategoryInput = oneLineInput.max(80).describe("The category section the rule goes under, e.g. Data access, Naming, Security (one line)");
export const codeRuleExampleInput = z.object({
  language: z.string().trim().min(1).regex(/^[A-Za-z0-9_+.#-]+$/, "letters, digits and _ + . # - only").describe("The code fence's language, e.g. csharp"),
  do: z.string().trim().min(1).describe("A few lines of code that follow the rule"),
  dont: z.string().trim().min(1).optional().describe("A few lines that break it, when that helps"),
}).describe("A short Do (and Don't) example, when it makes the rule clearer");

export type CodeRuleExampleInput = z.infer<typeof codeRuleExampleInput>;
