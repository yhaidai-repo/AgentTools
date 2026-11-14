import type { CodeRuleExample } from "../models/CodeRuleExample";
import type { FencedBlock } from "../models/FencedBlock";

const EXAMPLE_START = /^\*\*Example\*\*[ \t]*\r?$/m;

// The record's **Example**: a `Do:` line and, when it helps, a `Don't:` line, each followed by a fenced block. Null when
// the record has no example or its Do block is missing.
export function parseCodeRuleExample(recordText: string): CodeRuleExample | null {
  const start = EXAMPLE_START.exec(recordText);

  if (!start) {
    return null;
  }

  const body = recordText.slice(start.index);
  const sample = fencedBlock(body, "Do");

  return sample ? { language: sample.language, do: sample.code, dont: fencedBlock(body, "Don't")?.code ?? null } : null;
}

function fencedBlock(body: string, label: string): FencedBlock | null {
  const pattern = new RegExp(`^${label}:[ \\t]*\\r?\\n(?:[ \\t]*\\r?\\n)?(\`{3,})([^\\r\\n]*)\\r?\\n([\\s\\S]*?)\\r?\\n\\1[ \\t]*\\r?$`, "m");
  const found = pattern.exec(body);

  return found ? { language: found[2].trim(), code: found[3] } : null;
}
