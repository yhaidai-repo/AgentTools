"use client";

import { useState, type CSSProperties, type DragEvent, type KeyboardEvent } from "react";
import { ExternalLink } from "@powerloom/ui";
import { matchingAgents } from "@/lib/agentSearch";
import type { FlowAgent } from "@/models/FlowAgent";
import { useAgentColor } from "./PipelineContext";

export const DRAG_TYPE = "application/powerloom-flow-agent";

interface PaletteProps {
  agents: FlowAgent[];
  /** Each agent's page in Management, by agent id (built on the server). */
  agentUrls: Readonly<Record<string, string>>;
  error: string | null;
  folded: boolean;
  onToggleFold(): void;
  onAdd(agent: FlowAgent): void;
}

// Today's agents (from agent_config.agent), floating over the canvas: drag one onto the canvas, or click it to add it. The
// search narrows the list; folded, the panel is a strip of colour dots that still drag and add. The search text is kept
// while folded.
export function Palette({ agents, agentUrls, error, folded, onToggleFold, onAdd }: PaletteProps) {
  const [query, setQuery] = useState("");

  if (folded) {
    return (
      <aside className="palette glass folded">
        <FoldButton folded onToggle={onToggleFold} />
        {agents.map((agent) => <AgentDot key={agent.id} agent={agent} onAdd={onAdd} />)}
      </aside>
    );
  }

  const matches = matchingAgents(agents, query);
  const isMiss = matches.length === 0 && query.trim() !== "";

  return (
    <aside className="palette glass">
      <div className="palette-head">
        <h2>Agents</h2>
        <FoldButton folded={false} onToggle={onToggleFold} />
      </div>
      <AgentSearch query={query} matches={matches} onQueryChange={setQuery} onAdd={onAdd} />
      {error && <div className="palette-error">Agents could not be read: {error}. Set FLOW_AGENTS_STUB=1 for a stubbed list.</div>}
      <div className="palette-list">
        {isMiss && <div className="palette-none">No agent matches</div>}
        {matches.map((agent) => <AgentRow key={agent.id} agent={agent} url={agentUrls[agent.id]} onAdd={onAdd} />)}
      </div>
    </aside>
  );
}

interface AgentSearchProps {
  query: string;
  matches: readonly FlowAgent[];
  onQueryChange(query: string): void;
  onAdd(agent: FlowAgent): void;
}

// Esc clears the search; Enter adds the one agent left, as a click on it would.
function AgentSearch({ query, matches, onQueryChange, onAdd }: AgentSearchProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      onQueryChange("");

      return;
    }

    if (event.key === "Enter" && matches.length === 1) {
      onAdd(matches[0]);
    }
  };

  return <input className="palette-search" value={query} onChange={(event) => onQueryChange(event.target.value)} onKeyDown={onKeyDown} placeholder="Search agents" aria-label="Search agents" />;
}

interface AgentPartProps {
  agent: FlowAgent;
  onAdd(agent: FlowAgent): void;
}

function AgentRow({ agent, url, onAdd }: AgentPartProps & { url: string | undefined }) {
  const color = useAgentColor(agent.id);

  return (
    <div className={`palette-agent${agent.enabled ? "" : " off"}`} style={{ "--agent-color": color } as CSSProperties} draggable onDragStart={(event) => startDrag(event, agent)} onClick={() => onAdd(agent)} title={rowTitle(agent)}>
      <span className="dot" />
      <span className="label">{agent.label}</span>
      {!agent.enabled && <span className="paused">paused</span>}
      {url && <OpenLink url={url} label={agent.label} />}
    </div>
  );
}

function AgentDot({ agent, onAdd }: AgentPartProps) {
  const color = useAgentColor(agent.id);

  return <div className={`palette-dot${agent.enabled ? "" : " off"}`} style={{ "--agent-color": color } as CSSProperties} draggable onDragStart={(event) => startDrag(event, agent)} onClick={() => onAdd(agent)} title={agent.label} role="button" aria-label={agent.label} />;
}

// A link drags as a link (its own drag start bubbles here), never as the agent, and its click does not add the agent.
function OpenLink({ url, label }: { url: string; label: string }) {
  const text = `Open ${label} in Management`;

  return (
    <ExternalLink className="palette-open" href={url} title={text} aria-label={text} onClick={(event) => event.stopPropagation()}>
      ↗
    </ExternalLink>
  );
}

function FoldButton({ folded, onToggle }: { folded: boolean; onToggle(): void }) {
  const label = folded ? "Show the agents" : "Fold the agents";

  return (
    <button type="button" className="palette-fold" onClick={onToggle} title={label} aria-label={label} aria-expanded={!folded}>
      <ChevronIcon />
    </button>
  );
}

function ChevronIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 3.5L5.5 8l4.5 4.5" />
    </svg>
  );
}

function startDrag(event: DragEvent<HTMLElement>, agent: FlowAgent) {
  if (event.target !== event.currentTarget) {
    return;
  }

  event.dataTransfer.setData(DRAG_TYPE, agent.id);
  event.dataTransfer.effectAllowed = "move";
}

function rowTitle(agent: FlowAgent): string {
  return agent.description ? `${agent.id}\n${agent.description}` : agent.id;
}
