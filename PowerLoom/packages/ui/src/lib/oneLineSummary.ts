const HEADING_OR_LIST_MARK = /^\s{0,3}(?:#{1,6}\s+|[-*+]\s+|>\s+|\d+\.\s+)/gm;
const LINK = /\[([^\]]*)\]\([^)]*\)/g;
const EMPHASIS_OR_CODE = /(\*\*|__|[*_`~])/g;

/** Markdown written as one line of plain words: marks of headings, lists, emphasis, code and links removed, white space collapsed. */
export function plainLine(markdown: string): string {
  return markdown.replace(HEADING_OR_LIST_MARK, "").replace(LINK, "$1").replace(EMPHASIS_OR_CODE, "").replace(/\s+/g, " ").trim();
}

/** The text cut at the last word that fits `limit`, with "…" after it; the text itself when it fits. */
export function cutAtWord(text: string, limit: number): string {
  if (text.length <= limit) {
    return text;
  }

  const cut = text.slice(0, limit + 1);
  const lastSpace = cut.lastIndexOf(" ");
  const kept = lastSpace > 0 ? cut.slice(0, lastSpace) : text.slice(0, limit);

  return `${kept.trimEnd()}…`;
}

/** A session's summary as the one line its row shows. */
export function summaryLine(markdown: string, limit = 160): string {
  return cutAtWord(plainLine(markdown), limit);
}
