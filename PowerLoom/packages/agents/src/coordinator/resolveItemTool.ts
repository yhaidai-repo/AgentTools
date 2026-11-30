import { defineTool } from "@agenttools/runtime";
import { COORDINATION_LIMITS } from "@powerloom/core";
import { z } from "zod";
import { resolveItemVia } from "./autoCoordinationApi";
import type { AutoCoordinationTarget } from "./models/AutoCoordinationTarget";
import { RESOLVE_ACTIONS } from "./models/ResolveAction";

export const RESOLVE_ITEM_TOOL = "resolve_item";

const ANSWER_VALUE = z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]);

const INPUT = {
  item: z.string().trim().min(1).describe("The open item's id, e.g. Q-12-003, HT-12-001 or XT-12-002"),
  action: z.enum(RESOLVE_ACTIONS).describe("answer: answer a question, or finish a person's task (done); dismiss: dismiss a question, or cancel a person's task or a worker's task; rerun: continue a worker's blocked task (it runs again from what its last run kept)"),
  why: z.string().trim().min(1).max(COORDINATION_LIMITS.why).describe("Why you decided so, from the task, the evidence and the workers' results: kept in your decision log as an assumption"),
  answer: z.string().trim().optional().describe("The answer for a question without a form, e.g. one of its options; for an item with a form, its comment"),
  answers: z.record(z.string(), ANSWER_VALUE).optional().describe("For an item with a form: {fieldId: value} for the fields you answer"),
};

// The Coordinator of an Auto orchestrated flow resolves what waits in its own execution in a person's place (user decision 2026-11-26).
// PowerLoom decides whether it may (its execution only, nothing only a person can act on, the caps), records each action as an assumption
// in the decision log and names the Coordinator on the item; a refusal comes back as the call's error.
export function createResolveItemTool(target: AutoCoordinationTarget) {
  return defineTool({
    name: RESOLVE_ITEM_TOOL,
    annotations: { readOnly: false, destructive: true },
    description: "Resolve an open item of your Auto flow execution in a person's place, so the flow goes on without one: answer or dismiss a question (with its form's answers), finish or cancel a person's task, continue a worker's blocked task, or cancel a worker's task. Only items of your own execution; access, credentials, documents to attach and fact proposals stay for a person. Each call is kept in your decision log as an assumption with why, and the number of answers and continues per execution and per task is capped.",
    input: INPUT,
    handler: async (input) => {
      const resolved = await resolveItemVia(target, { itemId: input.item, action: input.action, why: input.why, answer: input.answer ?? null, answers: input.answers ?? null });

      if (!resolved.ok) {
        return { text: `Not resolved: ${resolved.error}`, isError: true };
      }

      return { text: `${resolved.value.itemId} is ${resolved.value.status}; recorded in your decision log as an assumption.` };
    },
  });
}
