import type { SubagentDefinition } from "./SubagentDefinition";

/** What the runner gives a run explicitly, in place of the commands, agents, skills, hooks and settings its working folder would carry: the CLI's own
 *  discovery of those in the folder (it follows links, and finds a nested `.claude` when a file is read) is off, since a folder the agent can write can
 *  name a hook that runs with the CLI's rights. Everything here is read by the runner from places the agent cannot write. */
export interface AgentExtensions {
  /** Folders of local plugins (commands, skills): runner-owned, read-only to the agent. A plugin's commands are named `<plugin>:<command>`; the Skill tool also takes the bare name. */
  plugins: string[];
  /** The skills (the plugins' commands, as `<plugin>:<command>`) the run may use; every other skill, the CLI's own bundled ones included, is hidden from it and refused. */
  skills: string[];
  /** Sub-agents by name. */
  agents: Record<string, SubagentDefinition>;
  /** Settings of the run (hooks, permissions), added under the runtime's own protections. */
  settings: Record<string, unknown>;
  /** A home folder of the runner's own that a CLI which reads user-level files from its home (Codex: `.agents/skills`) is started with, instead of the runner's home: the skills it holds are the run's, and nothing else is read from the home. */
  cliHome?: string;
}
