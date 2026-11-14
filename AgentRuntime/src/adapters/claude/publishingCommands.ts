import { gitCommand } from "./gitSegment";
import { commandSegments } from "./shellSegments";

// Implementation agents commit locally only: pushing and pull requests are a person's step. The sandbox has no network and no
// credentials, so these would fail anyway; the refusal says why, and an agent does not spend its calls on them.
const PUBLISHING_COMMANDS: { pattern: RegExp; label: string }[] = [
  { pattern: /(?:^|[\s;&|(`])git(?:\.exe)?(?:\s+(?:-[cC]\s+\S+|--?[\w-]+(?:=\S+)?))*\s+push(?=$|[\s;&|)`])/i, label: "git push" },
  { pattern: /(?:^|[\s;&|(`])gh(?:\.exe)?\s+pr(?=$|[\s;&|)`])/i, label: "gh pr" },
  { pattern: /(?:^|[\s;&|(`])az(?:\.cmd)?\s+repos\s+pr(?=$|[\s;&|)`])/i, label: "az repos pr" },
];

// The git subcommands that talk to a remote, besides push: they need the network and the host's credentials.
const REMOTE_GIT_SUBCOMMANDS = ["fetch", "pull", "clone", "remote"];

/** The name of the publishing or remote command the shell command holds (`git push`, `gh pr`, `git fetch`), or null. */
export function publishingLabel(command: string): string | null {
  return PUBLISHING_COMMANDS.find((entry) => entry.pattern.test(command))?.label ?? remoteGitLabel(command);
}

function remoteGitLabel(command: string): string | null {
  const subcommand = commandSegments(command).map((segment) => gitCommand(segment)?.subcommand).find((name) => name !== undefined && REMOTE_GIT_SUBCOMMANDS.includes(name));

  return subcommand ? `git ${subcommand}` : null;
}
