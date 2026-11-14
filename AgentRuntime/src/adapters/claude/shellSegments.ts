// Quoted text is one piece, so a `;` or `|` inside a commit message doesn't split the command. A single `&` runs the command
// before it in the background and the next one beside it: `git status & sh x.sh` is two segments, and each is looked at.
const PIECES = /"(?:\\.|[^"\\])*"|'[^']*'|&&|\|\||[;|\n]|[^"';|&\n]+|&/g;
const SEPARATORS = ["&&", "||", ";", "|", "\n", "&"];
// `2>&1` and `&>` are redirects, not separators: their `&` is set aside while the command is cut up.
const DESCRIPTOR_AMPERSAND = "\u0001";

export function commandSegments(command: string): string[] {
  const segments = [""];
  const protectedCommand = command.replace(/>&/g, `>${DESCRIPTOR_AMPERSAND}`).replace(/&>/g, `${DESCRIPTOR_AMPERSAND}>`);

  for (const piece of protectedCommand.match(PIECES) ?? []) {
    if (SEPARATORS.includes(piece)) {
      segments.push("");
    } else {
      segments[segments.length - 1] += piece;
    }
  }

  return segments
    .map((segment) => segment.split(DESCRIPTOR_AMPERSAND).join("&").trim().replace(/^\(+\s*/, "").replace(/\)+$/, "").trim())
    .filter((segment) => segment !== "");
}
