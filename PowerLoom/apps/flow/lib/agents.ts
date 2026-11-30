import { PostgresAgentConfigStore, type AgentDefinition } from "@agenttools/config";
import { withoutRetiredAgents } from "@powerloom/core";
import type { AgentColorSource } from "@powerloom/ui";
import type { FlowAgent } from "@/models/FlowAgent";
import { getPool } from "./db";

export interface AgentPalette {
  agents: FlowAgent[];
  /** Every stored agent (retired ones too) in the config's order with its chosen colour: an agent's colour on the canvas is the chosen one, else its slot here. */
  colors: AgentColorSource[];
  /** The model id of each stored agent by agent id: what the New task form's first option names. */
  agentModels: Record<string, string>;
  /** Where the list came from: the DB, or the stub (FLOW_AGENTS_STUB=1). */
  source: "database" | "stub";
  /** Set when the DB read failed; the palette is then empty. */
  error: string | null;
}

// Today's agents for the palette, read server-side from agent_config.agent (never from the browser).
// FLOW_AGENTS_STUB=1 serves a fixed list instead, for a PC without the compose stack.
export async function loadAgentPalette(): Promise<AgentPalette> {
  if (process.env.FLOW_AGENTS_STUB === "1") {
    return { agents: STUB_AGENTS, colors: STUB_AGENTS.map((agent) => ({ id: agent.id, label: agent.label })), agentModels: Object.fromEntries(STUB_AGENTS.map((agent) => [agent.id, "claude-opus-5-5"])), source: "stub", error: null };
  }

  try {
    const definitions = await new PostgresAgentConfigStore(getPool()).list();

    return { agents: paletteAgentsOf(definitions), colors: colorsOf(definitions), agentModels: modelsOf(definitions), source: "database", error: null };
  } catch (error) {
    return { agents: [], colors: [], agentModels: {}, source: "database", error: error instanceof Error ? error.message : String(error) };
  }
}

// Every stored agent in the config's order (retired ones too): an agent keeps its colour on the run pages whatever the
// palette shows.
export async function loadAgentColors(): Promise<AgentColorSource[]> {
  return colorsOf(await new PostgresAgentConfigStore(getPool()).list());
}

function modelsOf(definitions: AgentDefinition[]): Record<string, string> {
  return Object.fromEntries(definitions.map((agent) => [agent.id, agent.model.model]));
}

function colorsOf(definitions: AgentDefinition[]): AgentColorSource[] {
  return definitions.map((agent) => ({ id: agent.id, color: agent.color, label: agent.label }));
}

// An agent's name as people read it; null when it is no longer configured.
export async function loadAgentLabel(agentId: string): Promise<string | null> {
  return (await new PostgresAgentConfigStore(getPool()).get(agentId))?.label ?? null;
}

/**
 * The agents a flow can use: every stored agent but the retired ones, whose stored copy stays for the runs that name it,
 * and those that handle no task kind (a permissions record such as the MCP's), which can never be a node.
 */
export function paletteAgentsOf(definitions: AgentDefinition[]): FlowAgent[] {
  return withoutRetiredAgents(definitions).filter((agent) => agent.handles.length > 0).map(toFlowAgent);
}

function toFlowAgent(agent: AgentDefinition): FlowAgent {
  return {
    id: agent.id,
    label: agent.label,
    description: agent.description,
    enabled: agent.enabled,
    handles: [...agent.handles],
    canAssign: [...agent.canAssign],
    coordinator: agent.capabilities?.integrations?.coordinatorTools === true,
  };
}

const STUB_AGENTS: FlowAgent[] = [
  { id: "research", label: "Research", description: "Answers research tasks on a PBI.", enabled: true, handles: ["research"], canAssign: [] },
  { id: "refinement", label: "Refinement", description: "Refines a PBI.", enabled: true, handles: ["refinement"], canAssign: ["research"] },
  { id: "planning", label: "Planning", description: "Plans the implementation.", enabled: true, handles: ["planning"], canAssign: ["research", "planning"] },
  { id: "coding", label: "Coding", description: "Implements the plan.", enabled: true, handles: ["implementation"], canAssign: ["research"] },
  { id: "reviewer", label: "Reviewer", description: "Reviews pull requests.", enabled: true, handles: ["review"], canAssign: [] },
];
