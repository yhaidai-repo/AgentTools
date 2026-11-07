// A command's refusal comes as one text; zod's prettified errors put one problem per line.
export function problemLines(error: string): string[] {
  const lines = error.split("\n").map((line) => line.replace(/^[✖→\s]+/, "").trim()).filter(Boolean);

  return lines.length > 0 ? lines : [error];
}
