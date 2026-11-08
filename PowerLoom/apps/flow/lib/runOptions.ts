import { enabledRepos } from "@powerloom/core";
import { agentNodesOf } from "@powerloom/core/src/models/FlowDefinition";
import { disabledAgentsOf } from "./disabledAgents";
import { loadAgentPalette } from "./agents";
import { configUrl } from "./configUrl";
import { getDb } from "./db";
import { getFlow } from "./flows";
import { loadRunTargets, type RunTargets } from "./targets";

// A planning or implementation run works in a repo: a new task needs one named.
const REPO_KINDS = ["planning", "implement"];

/** What the Run dialog needs: the targets of the vault, the flow's agents that are switched off and the repos a new task may name. */
export interface RunOptions extends RunTargets {
  disabledAgents: string[];
  /** The vault's enabled repositories, by catalogue name. */
  repos: string[];
  /** The flow has a planning or implementation node, so a new task must name a repo. */
  needsRepo: boolean;
  /** Where the repositories are turned on: the Configuration app's settings. */
  settingsHref: string;
}

export async function loadRunOptions(vault: string, flowId: string): Promise<RunOptions> {
  const [targets, flow, palette, repos] = await Promise.all([loadRunTargets(vault), getFlow(flowId, vault), loadAgentPalette(), enabledRepos(getDb(), vault)]);
  const disabledAgents = flow && palette.error === null ? disabledAgentsOf(flow.definition, palette.agents) : [];
  const needsRepo = flow !== null && agentNodesOf(flow.definition).some((node) => REPO_KINDS.includes(node.kind));

  return { ...targets, disabledAgents, repos: repos.map((row) => row.name), needsRepo, settingsHref: `${configUrl()}/settings` };
}
