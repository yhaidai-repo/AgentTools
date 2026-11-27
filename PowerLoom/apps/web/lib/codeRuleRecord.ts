const WHY_LINE = /^- Why:[ \t]*(.*)$/m;
const SOURCE_LINE = /^- Source:[ \t]*(.*)$/m;
const QUOTE_LINE = /^- Quote:[ \t]*(.*)$/m;
const CREATED = /Created: (\d{4}-\d{2}-\d{2})/;
const STATUS_WORD = /^> \*\*(\w+)\*\*/m;
const REPLACED_BY = /replaced by ((?:RV|GR)-\d+)/;
const RESOLVED_HEADING = /^### \[RESOLVED\] /;

export function whyOf(ruleText: string): string {
  return WHY_LINE.exec(ruleText)?.[1].trim() ?? "";
}

export function sourcesOf(ruleText: string): string[] {
  const line = SOURCE_LINE.exec(ruleText)?.[1] ?? "";

  return line.split(";").map((source) => source.trim()).filter((source) => source !== "");
}

export function quoteOf(ruleText: string): string {
  return QUOTE_LINE.exec(ruleText)?.[1].trim() ?? "";
}

export function createdOf(ruleText: string): string | null {
  return CREATED.exec(ruleText)?.[1] ?? null;
}

// Plain words for the rule's state: in use, no longer needed (marked resolved), replaced by another rule, or the note's own status word.
export function statusLabelOf(ruleText: string, isActive: boolean): string {
  if (isActive) {
    return "In use";
  }

  const replacement = REPLACED_BY.exec(ruleText)?.[1];

  if (replacement) {
    return `Replaced by ${replacement}`;
  }

  if (RESOLVED_HEADING.test(ruleText)) {
    return "No longer needed";
  }

  return STATUS_WORD.exec(ruleText)?.[1] ?? "No longer needed";
}
