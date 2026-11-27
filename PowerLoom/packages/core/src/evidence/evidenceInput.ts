import { z } from "zod";

export const evidenceItemInput = z.object({
  source: z.string().min(1).describe("The source id a tool result ended with, e.g. 'S12'; 'S0' is the task message; 'web' for a page you searched or fetched (ref = its URL)"),
  ref: z.string().min(1).describe("Where it is for a reader: '<repo>/<path>:<line>' and symbol, a doc path, a page link, a query and its environment, an item or attachment id, a URL"),
  note: z.string().min(1).describe("What this source shows, in one line"),
  quote: z.string().optional().describe("Optional: the exact words from that source that show it"),
});

// The evidence field every Better agent's result and task tools share (framework P5).
export const evidenceInput = z.array(evidenceItemInput).min(1);
