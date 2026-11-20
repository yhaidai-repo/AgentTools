import type { BuildCommands } from "@powerloom/db";

// The repo's configured build and test commands as the first message states them: the plan's verify steps take them as
// they are, so the planning run never learns them by building (run 7006 built throwaway projects to find out).
export function repoCommandsBlock(repoName: string | null, commands: BuildCommands): string {
  if (!repoName) {
    return "<repo-commands>none: the work has no repo.</repo-commands>";
  }

  const configured = [commandLine("Build", commands.build), commandLine("Test", commands.test)].filter((line) => line !== null);
  const lines = configured.length > 0
    ? [...configured, "The implementation run builds and tests with these in its sandbox; use them as they are in the plan's verify steps."]
    : [`No build or test command is configured for ${repoName} (Settings → Repositories): name the commands the plan assumes in write_plan.assumptions.`];

  return ["<repo-commands>", ...lines, "A planning run doesn't build, test or run the toolchain to probe it: PowerLoom refuses build tools in its shell.", "</repo-commands>"].join("\n");
}

function commandLine(label: string, command: string | null): string | null {
  return command ? `${label}: \`${command}\`` : null;
}
