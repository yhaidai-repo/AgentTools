// A `#` inside double quotes belongs to the value.
const VALUE_AND_COMMENT = /^((?:"[^"]*"|[^"#]|(?<!\s)#)*?)(?:(?:^|\s+)#\s*(.*))?$/;
const KEY_LINE = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/;

// A top-level `key: value  # comment` line; null for any other line.
export function parseKeyLine(line: string): { key: string; value: string; comment: string } | null {
  const match = KEY_LINE.exec(line.trimEnd());

  if (!match) {
    return null;
  }

  const rest = match[2]?.trim() ?? "";
  const split = VALUE_AND_COMMENT.exec(rest);

  return { key: match[1], value: (split?.[1] ?? rest).trim(), comment: split?.[2]?.trim() ?? "" };
}

export function unquoted(value: string): string {
  return /^(["']).*\1$/.test(value) ? value.slice(1, -1) : value;
}
