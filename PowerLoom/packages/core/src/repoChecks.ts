import { z } from "zod";
import type { RepoCheck } from "./models/RepoCheck";
import { repoCommandInput } from "./repoCommands";

const MAX_CHECKS = 10;
const CHECK_NAME = /^\w[\w .-]{0,39}$/;

/** One check as input: a short name and a command the sandbox would route (it may carry `{files}`). */
export const repoCheckInput = z.object({
  name: z.string().trim().regex(CHECK_NAME, "a check's name is up to 40 letters, digits, spaces, dots and dashes"),
  command: repoCommandInput.refine((command) => command.length > 0, "a check needs a command"),
});

export const repoChecksInput = z.array(repoCheckInput).max(MAX_CHECKS).superRefine((checks, context) => {
  const names = checks.map((check) => check.name.toLowerCase());

  if (new Set(names).size !== names.length) {
    context.addIssue({ code: "custom", message: "each check needs its own name" });
  }
});

/** The Settings text of a repo's checks: one `name: command` per line. */
export function checksText(checks: RepoCheck[]): string {
  return checks.map((check) => `${check.name}: ${check.command}`).join("\n");
}

/** The checks a Settings text lists, or the first line that isn't `name: command`. */
export function parseChecksText(text: string): { checks: RepoCheck[] } | { error: string } {
  const lines = text.split("\n").map((line) => line.trim()).filter((line) => line.length > 0);
  const checks: RepoCheck[] = [];

  for (const line of lines) {
    const colon = line.indexOf(":");

    if (colon < 1) {
      return { error: `"${line}" is not "name: command"` };
    }

    checks.push({ name: line.slice(0, colon).trim(), command: line.slice(colon + 1).trim() });
  }

  return { checks };
}
