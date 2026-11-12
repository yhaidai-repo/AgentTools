import type { SubagentDefinition } from "@agenttools/runtime";

/** A sub-agent read from GSD's agent file, or why it was not. */
export type SubagentParse = { found: true; name: string; definition: SubagentDefinition } | { found: false; reason: string };
