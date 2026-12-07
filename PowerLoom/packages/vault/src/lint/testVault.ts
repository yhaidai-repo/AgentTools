import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { LintIssue } from "../models/LintIssue";
import { lintNote } from "./lintNote";
import { readLintRules } from "./readLintRules";
import { readVaultIndex } from "./readVaultIndex";

// A throwaway vault for the linter's tests, with rule blocks shaped like a real vault's.
export const AGENTS_RULES = `# Maintaining this vault

## Frontmatter (every non-draft note)
\`\`\`yaml
title: string                      # required
project: <key>                     # omit for common root notes
type: business | tech | plan | log   # required
audience: [dev, agent]             # required
status: current | needs-review | stale   # required
verified_against: "git <sha> @ <repo path>" | "session YYYY-MM-DD"
state: planned | merged            # required on hub and plan notes
tags: [<key>, ...]
\`\`\`

## Verification
\`\`\`yaml
other: block   # required
\`\`\`
`;

export const POWERLOOM_RULES = `# PowerLoom tools

## Vault notes PowerLoom reads
**Drafts** (\`draft/<unique-name>.md\`):
\`\`\`yaml
title: string
type: draft
status: draft
captured: YYYY-MM-DD
source: "user message" | "session finding"
target: "[[note]] or folder where it should end up"
\`\`\`

## Next section
`;

export const FIELDS: Record<string, string> = { title: "A note", type: "tech", audience: "[dev]", status: "current" };

export const DRAFT_FIELDS: Record<string, string> = { title: "A draft", type: "draft", status: "draft", captured: "2026-12-07", source: "user message", target: "\"[[shop-orders]]\"" };

// A note with the schema's required fields; an `undefined` value leaves its key out.
export function note(body = "Facts.", fields: Record<string, string | undefined> = {}): string {
  return withFrontmatter({ ...FIELDS, ...fields }, body);
}

export function draft(body = "## Captured\nFacts.", fields: Record<string, string | undefined> = {}): string {
  return withFrontmatter({ ...DRAFT_FIELDS, ...fields }, body);
}

export async function makeVault(files: Record<string, string> = {}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "vault-lint-"));

  await writeFiles(root, { "AGENTS.md": AGENTS_RULES, "POWERLOOM.md": POWERLOOM_RULES, ...files });

  return root;
}

export async function writeFiles(root: string, files: Record<string, string>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
}

export async function lintIn(root: string, path: string, content: string): Promise<LintIssue[]> {
  return lintNote({ path, content, rules: await readLintRules(root), index: await readVaultIndex(root) });
}

function withFrontmatter(fields: Record<string, string | undefined>, body: string): string {
  const lines = Object.entries(fields).filter(([, value]) => value !== undefined).map(([key, value]) => `${key}: ${value}`);

  return ["---", ...lines, "---", body, ""].join("\n");
}
