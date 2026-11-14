// git's own options that take the next word as their value (`git -C dir -c user.name=x commit`).
const GIT_OPTIONS_WITH_VALUE = ["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env", "--super-prefix"];

/** The subcommand and the words after it of a git segment, without the options in front of it; null when it is not git. */
export function gitCommand(segment: string): { subcommand: string; args: string[] } | null {
  const words = segment.split(/\s+/);

  if (!/^git(?:\.exe)?$/i.test(words[0])) {
    return null;
  }

  const rest = words.slice(1);
  const index = subcommandIndex(rest);

  return index === -1 ? null : { subcommand: rest[index].toLowerCase(), args: rest.slice(index + 1) };
}

// The first word after git's own options (`git -C . commit` → `commit`).
function subcommandIndex(words: string[]): number {
  return words.findIndex((word, position) => !word.startsWith("-") && !GIT_OPTIONS_WITH_VALUE.includes(words[position - 1]));
}
