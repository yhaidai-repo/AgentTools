const GIST_CHARS = 160;

// The comment's first line without its markdown marks, short enough for one line.
export function gistOf(markdown: string): string {
  const firstLine = markdown.split("\n").find((line) => line.trim() !== "") ?? "";
  const plain = firstLine.replace(/[*_`#>]/g, "").trim();

  return plain.length > GIST_CHARS ? `${plain.slice(0, GIST_CHARS)}…` : plain;
}
