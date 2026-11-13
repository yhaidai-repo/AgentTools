import { readWorktreeText, writeWorktreeText } from "@agenttools/runtime";
import { isSafeHookCommand } from "./gsdHookCommand";
import type { HookMatcher } from "./models/HookMatcher";

const SETTINGS_FILE = ".claude/settings.local.json";
// The CLI runs hooks in the runner with the CLI's rights, where a link in the worktree to /proc/self/environ would give the CLI's own token to a hook that
// reads `.planning/` or runs git on the run's files. Only the GSD hooks of gsdHookCommand stay; every other (context monitor, graph update, session state,
// phase boundary, config reload, update checks, the guards that read config or run git, the commit validator) is left out, and so is any hook whose
// command is not exactly the installer's own.

/** `settings` with only the allowed GSD hooks: a matcher keeps those of its hooks whose command runs one of them, and goes when none is left. */
export function onlySafeHooks(settings: Record<string, unknown>): Record<string, unknown> {
  const hooks = (settings.hooks ?? {}) as Record<string, HookMatcher[]>;
  const kept = Object.entries(hooks).map(([event, matchers]) => [event, matchers.map(keepSafe).filter((matcher) => (matcher.hooks ?? []).length > 0)] as const);

  return { ...settings, hooks: Object.fromEntries(kept.filter(([, matchers]) => matchers.length > 0)) };
}

/** Rewrites the worktree's `.claude/settings.local.json` (GSD's installer wrote it) to the allowed hooks. Call it before the control files are locked. */
export async function restrictGsdHooks(worktree: string): Promise<void> {
  const text = await readWorktreeText(worktree, SETTINGS_FILE);

  if (text === null) {
    return;
  }

  await writeWorktreeText(worktree, SETTINGS_FILE, `${JSON.stringify(onlySafeHooks(JSON.parse(text) as Record<string, unknown>), null, 2)}\n`);
}

function keepSafe(matcher: HookMatcher): HookMatcher {
  return { ...matcher, hooks: (matcher.hooks ?? []).filter((hook) => typeof hook.command === "string" && isSafeHookCommand(hook.command)) };
}
