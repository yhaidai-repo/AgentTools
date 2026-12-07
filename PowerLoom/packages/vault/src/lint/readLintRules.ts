import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { LintedFile } from "../models/LintedFile";
import type { LintRules } from "../models/LintRules";
import { warningIssue } from "./lintIssues";
import { normalizedContent } from "./noteContent";
import { parseDraftKeys, parseFieldRules } from "./parseRuleBlocks";

const SCHEMA_FILE = "AGENTS.md";
const TEMPLATE_FILE = "POWERLOOM.md";

export async function readLintRules(vaultRoot: string): Promise<LintRules> {
  const [fields, draftKeys] = await Promise.all([
    readRule(vaultRoot, SCHEMA_FILE, parseFieldRules),
    readRule(vaultRoot, TEMPLATE_FILE, parseDraftKeys),
  ]);
  const problems = [
    ...(fields ? [] : [checkOff(SCHEMA_FILE, "frontmatter checks are off: AGENTS.md has no readable yaml block under \"## Frontmatter\"")]),
    ...(draftKeys ? [] : [checkOff(TEMPLATE_FILE, "draft checks are off: POWERLOOM.md has no readable \"**Drafts**\" yaml block under \"## Vault notes PowerLoom reads\"")]),
  ];

  return { fields, draftKeys, problems };
}

async function readRule<T>(vaultRoot: string, file: string, parse: (text: string) => T | null): Promise<T | null> {
  const text = await readFile(join(vaultRoot, file), "utf8").catch(() => null);

  return text === null ? null : parse(normalizedContent(text));
}

function checkOff(path: string, message: string): LintedFile {
  return { path, issues: [warningIssue("rules", message)] };
}
