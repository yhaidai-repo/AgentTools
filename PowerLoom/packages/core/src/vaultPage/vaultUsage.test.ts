import assert from "node:assert/strict";
import { it } from "node:test";
import type { VaultUsageEvent } from "@powerloom/vault";
import type { NoteUsage } from "../models/NoteUsage";
import type { VaultNote } from "../models/VaultNote";
import { ALL_NOTE_AGENTS, noteUsage } from "./vaultUsage";

const since = new Date("2026-10-01T00:00:00Z");

const notes: VaultNote[] = [
  { path: "a.md", title: "A", authors: [] },
  { path: "b.md", title: "B", authors: [] },
  { path: "c.md", title: "C", authors: [] },
];

const events: VaultUsageEvent[] = [
  usage("a.md", "read", "claude-code", "2026-10-02T00:00:00Z"),
  usage("a.md", "search", "powerloom:tech-writer", "2026-10-03T00:00:00Z"),
  usage("b.md", "shell", "claude-code", "2026-09-01T00:00:00Z"),
  usage("b.md", "write", "claude-code", "2026-10-04T00:00:00Z"),
];

function usage(file: string, kind: VaultUsageEvent["kind"], agent: string, at: string): VaultUsageEvent {
  return { at: new Date(at), file, kind, agent };
}

function summaryOf(entry: NoteUsage) {
  return {
    path: entry.path,
    reads: entry.reads,
    searches: entry.searches,
    shell: entry.shell,
    writes: entry.writes,
    agents: entry.agents,
    lastUsed: entry.lastUsed?.toISOString() ?? null,
  };
}

it("counts each note's own events in the period and keeps its last use from the whole log", () => {
  const summaries = noteUsage(notes, events, since, ALL_NOTE_AGENTS).map(summaryOf);

  assert.deepEqual(summaries, [
    { path: "a.md", reads: 1, searches: 1, shell: 0, writes: 0, agents: ["claude-code", "powerloom:tech-writer"], lastUsed: "2026-10-03T00:00:00.000Z" },
    { path: "b.md", reads: 0, searches: 0, shell: 0, writes: 1, agents: [], lastUsed: "2026-09-01T00:00:00.000Z" },
    { path: "c.md", reads: 0, searches: 0, shell: 0, writes: 0, agents: [], lastUsed: null },
  ]);
});

it("counts only the chosen agent's events, PowerLoom's together under its name", () => {
  const summaries = noteUsage(notes, events, since, "PowerLoom").map(summaryOf);

  assert.equal(summaries[0]?.searches, 1);
  assert.equal(summaries[0]?.reads, 0);
  assert.deepEqual(summaries[0]?.agents, ["powerloom:tech-writer"]);
  assert.equal(summaries[1]?.writes, 0);
});
