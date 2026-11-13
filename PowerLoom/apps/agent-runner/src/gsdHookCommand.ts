// The GSD hooks that only look at the hook's own input (the tool call's command, path or text) and open nothing of the worktree (checked in
// @opengsd/gsd-core 1.19.0: hooks/gsd-prompt-guard.js, gsd-secret-read-guard.js; gsd-read-guard.js only tests that a path exists).
const SAFE_HOOK_SCRIPTS = ["gsd-prompt-guard.js", "gsd-read-guard.js", "gsd-secret-read-guard.js"];
const PROJECT_HOOKS = ' "$CLAUDE_PROJECT_DIR"/.claude/hooks/';
const NODE_ON_PATH = '"$(command -v node)"';

/** Whether a hook's command is exactly one of GSD's safe hooks as its installer writes it: a node finder the installer makes (the runner's own node,
 *  or the one on PATH), a space, the project dir variable and the script's path in `.claude/hooks`, and nothing else. A command that merely names a safe
 *  script (`echo x; node .../gsd-prompt-guard.js`) or finds another node is not one. `nodePath`: the node that ran the installer, which it bakes in. */
export function isSafeHookCommand(command: string, nodePath: string = process.execPath): boolean {
  return SAFE_HOOK_SCRIPTS.some((script) => hasOnlyScript(command, script, nodePath));
}

function hasOnlyScript(command: string, script: string, nodePath: string): boolean {
  const ending = `${PROJECT_HOOKS}${script}`;

  return command.endsWith(ending) && isNodeFinder(command.slice(0, -ending.length), nodePath);
}

function isNodeFinder(prefix: string, nodePath: string): boolean {
  return prefix === NODE_ON_PATH || prefix === bakedNodeFinder(nodePath);
}

// GSD's installer: its own node path first, then `command -v node`, then the usual places; the first executable absolute path wins.
function bakedNodeFinder(nodePath: string): string {
  const baked = nodePath.replace(/\\/g, "/");

  return `"$(for n in "${baked}" "$(command -v node)" /usr/local/bin/node /usr/bin/node; do [ -x "$n" ] && { [ "\${n#/}" != "$n" ] || [ "\${n#?:}" != "$n" ]; } && printf '%s' "$n" && break; done)"`;
}
