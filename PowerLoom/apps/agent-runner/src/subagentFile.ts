import type { SubagentDefinition } from "@agenttools/runtime";
import type { SubagentParse } from "./models/SubagentParse";

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
const KEY_LINE = /^([A-Za-z][\w-]*):[ \t]*(.*)$/;
const LIST_ITEM = /^[ \t]+-[ \t]*(.*)$/;

interface Field {
  inline: string;
  items: string[];
}

/** A sub-agent from GSD's agent file: `name`, `description`, `tools` and `disallowedTools` (each a comma list, a `[a, b]` list or a YAML list) from its front
 *  matter, the rest of the file as its instructions. Comment lines and every other key (colour, hooks) are ignored: nothing in the file can add a hook to the
 *  agent. An agent whose `tools` (or `disallowedTools`, when it has them) can't be read is not given: with no list it would get every tool of the run. */
export function parseSubagent(text: string): SubagentParse {
  const match = FRONT_MATTER.exec(text.replace(/\r\n/g, "\n"));

  if (!match) {
    return { found: false, reason: "it has no front matter" };
  }

  const fields = fieldsOf(match[1]);
  const name = fields.get("name")?.inline;
  const description = fields.get("description")?.inline;
  const prompt = match[2].trim();

  if (!name || !description || prompt === "") {
    return { found: false, reason: "it needs a name, a description and instructions" };
  }

  const tools = listOf(fields.get("tools"));
  const disallowed = fields.has("disallowedTools") ? listOf(fields.get("disallowedTools")) : undefined;

  if (tools === null || disallowed === null) {
    return { found: false, reason: `${name}: its tools can't be read, and without them it would get every tool of the run` };
  }

  const definition: SubagentDefinition = { description, prompt, tools, ...(disallowed ? { disallowedTools: disallowed } : {}) };

  return { found: true, name, definition };
}

function fieldsOf(front: string): Map<string, Field> {
  const fields = new Map<string, Field>();
  let current: Field | null = null;

  for (const line of front.split("\n")) {
    const key = KEY_LINE.exec(line);
    const item = LIST_ITEM.exec(line);

    if (key) {
      current = { inline: key[2].trim(), items: [] };
      fields.set(key[1], current);
    } else if (item && current) {
      current.items.push(item[1].trim());
    }
  }

  return fields;
}

// The names of a list in any of the forms; null when there is none to read.
function listOf(field: Field | undefined): string[] | null {
  if (!field) {
    return null;
  }

  const inline = field.inline.replace(/^\[|\]$/g, "").split(",");
  const names = [...inline, ...field.items].map((name) => name.trim().replace(/^["']|["']$/g, "")).filter((name) => name !== "");

  return names.length > 0 ? names : null;
}
