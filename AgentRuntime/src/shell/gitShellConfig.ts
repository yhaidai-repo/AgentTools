import { NO_HOOKS_PATH } from "./runnerGitConfig";

/** git settings handed over as GIT_CONFIG_COUNT / KEY_n / VALUE_n, which every git process of the shell reads without a
 *  `-c` on its command line: no repository found by walking into a bare repo planted under the worktree, no hooks, and no
 *  descent into a submodule (a gitlink in the worktree names a folder whose own `.git` the agent wrote). */
export function gitShellConfig(): Record<string, string> {
  const settings = [["safe.bareRepository", "explicit"], ["core.hooksPath", NO_HOOKS_PATH], ["core.fsmonitor", "false"], ["diff.ignoreSubmodules", "all"], ["submodule.recurse", "false"]];
  const env: Record<string, string> = { GIT_CONFIG_COUNT: String(settings.length) };

  settings.forEach(([key, value], index) => {
    env[`GIT_CONFIG_KEY_${index}`] = key;
    env[`GIT_CONFIG_VALUE_${index}`] = value;
  });

  return env;
}
