"use client";

// The card an orchestrated flow starts with: the card of its Coordinator (an agent with Coordinator tools), never chosen by
// hand (user decision 2026-11-28).
export function EntryMark({ label }: { label: string }) {
  return <span className="agent-node-entry" title={`${label} is the Coordinator: the flow starts with it, and its connections are the agents it may call`}>entry</span>;
}
