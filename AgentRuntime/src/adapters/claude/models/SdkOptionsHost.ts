import type { Conversation } from "../../../models/Conversation";
import type { AgentShellEnv } from "../../../shell/AgentShellEnv";
import type { ToolReports } from "../ToolReports";

// What the runtime adds to a request when it builds the SDK options.
export interface SdkOptionsHost {
  /** The folder of a run without its own. */
  projectDir: string;
  conversation: Conversation | undefined;
  apiProxied: boolean;
  /** Where the run's tools report their calls' progress; a run that doesn't read them leaves it out. */
  toolReports?: ToolReports;
  /** The run's clean shell environment; whoever made it disposes it when the run ends. It makes its temp home on the first shell command only. */
  shellEnv: AgentShellEnv;
  /** The runner's own shell may run the commands of a run that has no shell host (AGENT_SHELL_LOCAL=1: development and tests only). */
  shellLocal?: boolean;
}
