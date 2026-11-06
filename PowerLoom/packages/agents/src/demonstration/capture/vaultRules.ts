import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { SensitiveType } from "@powerloom/core";
import { vaultRootOf } from "@powerloom/core";
import { containedPath } from "@powerloom/vault";
import { z } from "zod";
import type { SensitiveRulesFile } from "./models/SensitiveRulesFile";
import type { VaultRules } from "./models/VaultRules";
import type { VaultRulesResult } from "./models/VaultRulesResult";
import { NO_VAULT_RULES, SENSITIVE_RULES } from "./sensitiveRules";

export const RULES_FILE = "sensitive-rules.json";

// The page script walks every match of a pattern, which only a global one allows.
const withGlobalFlag = (flags: string) => (flags.includes("g") ? flags : flags + "g");

const list = z.array(z.string()).default([]);

const sectionSchema = z.object({
  patterns: z.array(z.object({ source: z.string(), flags: z.string().default("g").transform(withGlobalFlag) })).default([]),
  labels: list,
  valueSelectors: list,
  sectionSelectors: list,
  wholeSelectors: list,
});

const fileSchema = z.record(z.string(), sectionSchema);

/** The rules the vault's `sensitive-rules.json` gives to the types that have none built in. A type with built-in rules needs
 *  nothing from the file, so a vault that adds no other type works without one. Anything that stops the rules from being
 *  read is a `problem`: hiding must never silently do less than the vault asked. */
export async function readVaultRules(vault: string, types: readonly SensitiveType[]): Promise<VaultRulesResult> {
  const needed = types.filter((type) => !hasBuiltInRules(type));

  if (needed.length === 0) {
    return { rules: NO_VAULT_RULES };
  }

  const file = await readRulesFile(vault);

  if ("problem" in file) {
    return file;
  }

  return mergedSections(file.content, needed);
}

function hasBuiltInRules(type: SensitiveType): boolean {
  const rule = SENSITIVE_RULES[type];

  return rule.patterns.length > 0 || rule.labels.length > 0;
}

async function readRulesFile(vault: string): Promise<{ content: SensitiveRulesFile } | { problem: string }> {
  const text = await readRulesText(vault);

  if ("problem" in text) {
    return text;
  }

  return parsedRules(text.text);
}

async function readRulesText(vault: string): Promise<{ text: string } | { problem: string }> {
  const root = vaultRootOf(vault);

  if (!root) {
    return { problem: `The vault folder of ${vault} isn't mounted, so ${RULES_FILE} can't be read` };
  }

  const path = join(root, RULES_FILE);

  if (!await isFile(path)) {
    return { problem: `${RULES_FILE} is missing in the root of vault ${vault}` };
  }

  const safe = await containedPath(root, path);

  if (!safe) {
    return { problem: `${RULES_FILE} in vault ${vault} points outside the vault` };
  }

  return readText(safe, vault);
}

async function readText(path: string, vault: string): Promise<{ text: string } | { problem: string }> {
  try {
    return { text: await readFile(path, "utf8") };
  } catch (error) {
    return { problem: `${RULES_FILE} in vault ${vault} can't be read: ${error instanceof Error ? error.message : String(error)}` };
  }
}

const isFile = (path: string) => stat(path).then((info) => info.isFile(), () => false);

function parsedRules(text: string): { content: SensitiveRulesFile } | { problem: string } {
  const json = parsedJson(text);

  if ("problem" in json) {
    return json;
  }

  const result = fileSchema.safeParse(json.value);

  if (!result.success) {
    const issue = result.error.issues[0];

    return { problem: `${RULES_FILE} isn't valid: ${issue.path.join(".") || "the file"} ${issue.message}` };
  }

  return { content: result.data };
}

function parsedJson(text: string): { value: unknown } | { problem: string } {
  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    return { problem: `${RULES_FILE} isn't valid JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
}

function mergedSections(content: SensitiveRulesFile, needed: readonly SensitiveType[]): VaultRulesResult {
  const sections: VaultRules[] = [];

  for (const type of needed) {
    const section = sectionOf(content, type);

    if ("problem" in section) {
      return section;
    }

    sections.push(section.rules);
  }

  return { rules: joined(sections) };
}

function sectionOf(content: SensitiveRulesFile, type: SensitiveType): VaultRulesResult {
  const section = content[type];

  if (!section) {
    return { problem: `${RULES_FILE} has no section for the sensitive type ${type}` };
  }

  if (!hasAnyRule(section)) {
    return { problem: `The ${type} section of ${RULES_FILE} has no rules` };
  }

  const rejected = section.patterns.map(patternProblem).find((problem) => problem !== null);

  return rejected ? { problem: `The ${type} section of ${RULES_FILE} has ${rejected}` } : { rules: section };
}

function hasAnyRule(section: VaultRules): boolean {
  return [section.patterns, section.labels, section.valueSelectors, section.sectionSelectors, section.wholeSelectors].some((rules) => rules.length > 0);
}

function patternProblem(pattern: { source: string; flags: string }): string | null {
  try {
    new RegExp(pattern.source, pattern.flags);

    return null;
  } catch (error) {
    return `a pattern that isn't a valid regular expression (${pattern.source}): ${error instanceof Error ? error.message : String(error)}`;
  }
}

function joined(sections: readonly VaultRules[]): VaultRules {
  return {
    patterns: sections.flatMap((section) => section.patterns),
    labels: sections.flatMap((section) => section.labels),
    valueSelectors: sections.flatMap((section) => section.valueSelectors),
    sectionSelectors: sections.flatMap((section) => section.sectionSelectors),
    wholeSelectors: sections.flatMap((section) => section.wholeSelectors),
  };
}
