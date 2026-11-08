"use client";

import type { CSSProperties } from "react";
import type { CallRow } from "@/models/CallRow";
import type { CallState } from "@/models/CallState";
import type { FlowAgent } from "@/models/FlowAgent";
import type { FlowNode } from "@/models/FlowDefinition";
import { useAgentColor } from "./PipelineContext";

const STATES: readonly { state: CallState; label: string; hint: string }[] = [
  { state: "required", label: "Required", hint: "The agent must hand off to it" },
  { state: "optional", label: "Optional", hint: "The agent may create its task" },
  { state: "off", label: "Off", hint: "Not called" },
];

interface NodeCallsPanelProps {
  node: FlowNode;
  rows: readonly CallRow[];
  onChange(agent: FlowAgent, state: CallState): void;
}

// The selected agent card's calls, its run parameters: each agent that takes a task kind is Required (the card's agent must
// hand off to it), Optional (it may create the task) or Off. The edges drawn on the canvas are the same calls, so a change
// here redraws them and a change to an edge shows here. Approval is not here: each run chooses it in the Run dialog.
export function NodeCallsPanel({ node, rows, onChange }: NodeCallsPanelProps) {
  return (
    <aside className="node-panel glass" aria-label={`${node.data.agentLabel} calls`}>
      <h2>{node.data.agentLabel} calls</h2>
      <div className="node-calls">
        {rows.map((row) => <CallRowView key={row.agent.id} row={row} onChange={onChange} />)}
      </div>
    </aside>
  );
}

function CallRowView({ row, onChange }: { row: CallRow; onChange(agent: FlowAgent, state: CallState): void }) {
  const color = useAgentColor(row.agent.id);

  return (
    <div className="node-call" style={{ "--agent-color": color } as CSSProperties} title={row.agent.id}>
      <span className="dot" />
      <span className="label">{row.agent.label}</span>
      <div className="call-states" role="radiogroup" aria-label={`${row.agent.label} call`}>
        {STATES.map((option) => (
          <button key={option.state} type="button" className={`call-state ${option.state}${option.state === row.state ? " current" : ""}`} role="radio" aria-checked={option.state === row.state} title={option.hint} onClick={() => onChange(row.agent, option.state)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
