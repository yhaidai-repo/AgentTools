// A valid action that reads one built-in, as a vault would hold it.
export const ECHO = `
import { defineAction, z } from "@powerloom/action-sdk";

console.log("loaded");

defineAction({
  input: z.object({ id: z.number().describe("The PBI's number"), note: z.string().default("") }),
  async run(context, input) {
    return { ok: true, value: { pbi: await context.call("pbi.read", { id: input.id }), note: input.note } };
  },
});
`;

export function echoManifest(name: string): Record<string, unknown> {
  return {
    name,
    version: "1.0.0",
    description: "Reads a PBI and gives it back.",
    entry: "main.ts",
    effect: "read",
    needsPersonYes: false,
    reads: ["pbi.read"],
    writes: [],
    hosts: [],
    secrets: [],
    timeoutSeconds: 30,
  };
}
