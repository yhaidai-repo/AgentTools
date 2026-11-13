import TurndownService from "turndown";

const turndown = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced" });

const HTML_TAG = /<\/?[a-z][a-z0-9]*[\s>/]/i;

// ADO multiline fields can be HTML or, in markdown mode, already markdown; converting markdown would escape it.
export function htmlToMarkdown(value: string): string {
  const text = value ?? "";

  return HTML_TAG.test(text) ? turndown.turndown(text).trim() : text.trim();
}
