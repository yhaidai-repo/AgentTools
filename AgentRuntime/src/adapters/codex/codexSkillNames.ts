// GSD's commands are Claude Code slash commands in the prompts (`/gsd-plan-phase`, `Skill gsd-execute-phase`); Codex's
// install of GSD names the same commands as skills, mentioned with a dollar sign. A path (`.claude/gsd-core/…`) stays.
const SLASH_COMMAND = /(?<![\w./~@-])\/(gsd-[a-z0-9-]+)(?![a-z0-9-]*\/)/g;
const SKILL_TOOL = /\bSkill (gsd-[a-z0-9-]+)/g;

export function codexSkillNames(text: string): string {
  return text.replace(SLASH_COMMAND, "$$$1").replace(SKILL_TOOL, "$$$1");
}

/** What a GSD run on Codex is told about its commands and tools, after its own instructions. */
export const CODEX_GSD_NOTE = [
  "GSD runs here as Codex skills.",
  "A command written $gsd-name is a skill: mention it and its instructions load. Its workflow, references and agents are files under .codex/gsd-core and .codex/agents of the worktree: read them with Read.",
  "Where GSD says Bash, Read, Write or Edit, use those tools.",
  "GSD's own tool runs as `node .codex/gsd-core/bin/gsd-tools.cjs <command>` from the worktree. Wherever GSD shows `$HOME/.codex/gsd-core/bin/gsd-tools.cjs`, or looks the tool up with a shell script, use that relative form: the shell refuses $HOME paths, variable assignments and `$(…)`.",
  "No one answers questions during this run: put them in your reply as text.",
].join(" ");
