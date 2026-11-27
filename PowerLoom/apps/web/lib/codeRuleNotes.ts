import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { parseCodeRules, type CodeRule } from "@powerloom/core";
import type { CodeRuleRow } from "@/models/CodeRuleRow";
import { createdOf, quoteOf, sourcesOf, statusLabelOf, whyOf } from "./codeRuleRecord";

const RULES_FOLDER = "code-rules";
const GLOBAL_FILE = "global.md";
const REPO_GLOBAL_FILE = "repo-global.md";

interface NoteFile {
  note: string;
  repo: string | null;
  path: string;
}

// Every rule of the vault's code-rules notes; a missing folder is no rules. Files that are not notes (_report-template.md,
// lock files starting with a dot) are skipped.
export async function readCodeRuleNotes(root: string): Promise<CodeRuleRow[]> {
  const files = await listNoteFiles(root);
  const rows = await Promise.all(files.map((file) => readNote(root, file)));

  return rows.flat();
}

async function listNoteFiles(root: string): Promise<NoteFile[]> {
  const names = await readdir(join(root, RULES_FOLDER)).catch(() => []);

  return names.filter(isNoteName).map(noteFileOf);
}

function isNoteName(name: string): boolean {
  return name.endsWith(".md") && !name.startsWith("_") && !name.startsWith(".");
}

// A repo named "global" keeps its rules in repo-global.md (codeRulesPath in core), so its key differs from the global note's.
function noteFileOf(name: string): NoteFile {
  const path = `${RULES_FOLDER}/${name}`;

  if (name === GLOBAL_FILE) {
    return { note: "global", repo: null, path };
  }

  if (name === REPO_GLOBAL_FILE) {
    return { note: "repo-global", repo: "global", path };
  }

  const repo = name.slice(0, -".md".length);

  return { note: repo, repo, path };
}

async function readNote(root: string, file: NoteFile): Promise<CodeRuleRow[]> {
  const text = await readFile(join(root, file.path), "utf8");
  const rules = parseCodeRules(text, file.repo === null ? "global" : "repo");

  return rules.map((rule) => rowOf(rule, file));
}

function rowOf(rule: CodeRule, file: NoteFile): CodeRuleRow {
  return {
    key: `${file.note}/${rule.id}`,
    id: rule.id,
    note: file.note,
    repo: file.repo,
    path: file.path,
    title: rule.title,
    category: rule.category,
    origin: rule.kind ?? "hand",
    appliesTo: rule.appliesTo,
    why: whyOf(rule.text),
    sources: sourcesOf(rule.text),
    quote: quoteOf(rule.text),
    example: rule.example ? { do: rule.example.do, dont: rule.example.dont } : null,
    statusLabel: statusLabelOf(rule.text, rule.active),
    isActive: rule.active,
    created: createdOf(rule.text),
  };
}
