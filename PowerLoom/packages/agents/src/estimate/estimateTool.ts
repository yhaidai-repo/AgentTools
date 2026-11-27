import type { AgentDefinition } from "@agenttools/config";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import type { EstimateDraft } from "./models/EstimateDraft";
import type { EstimateStage } from "./models/EstimateStage";
import type { RunEstimate } from "./RunEstimate";

type Input = z.infer<z.ZodObject<typeof INPUT>>;

export const ESTIMATE_INTEGRATION = "estimate";
export const ESTIMATE_TOOL = "record_estimate";
export const ESTIMATE_STAGES = ["refinement", "research", "planning", "implement", "test", "review", "docs", "demonstration"] as const;

const STAGE = z.object({
  stage: z.enum(ESTIMATE_STAGES),
  agent_hours: z.number().min(0).describe("Hours an agent works in this stage, incl. running the tests; not waiting for review"),
  user_hours: z.number().min(0).describe("The user's own time in this stage: answering its questions, reviewing its plan or code, fixing"),
});

const INPUT = {
  human_hours: z.number().positive().describe("Hours a developer alone, without an agent, needs to implement the PBI or task: code, tests, review fixes. Kept for comparison"),
  stages: z.array(STAGE).min(1).max(ESTIMATE_STAGES.length).refine(namesEachStageOnce, "Name each stage once.").optional().describe("The stages still ahead, each with its agent and user hours. Their sums are the agent and user totals"),
  agent_hours: z.number().positive().optional().describe("Hours an agent needs to implement it. Only without stages: with stages, their sum counts"),
  basis: z.string().min(1).describe("What drives the numbers: the areas that change, the unknowns, comparable work"),
  complexity: z.number().int().min(1).max(5).optional().describe("1 trivial, 2 small and local, 3 several files or one contract, 4 several components or a migration, 5 cross-system or unclear"),
  confidence: z.enum(["high", "medium", "low"]).optional().describe("high: every part checked in the code; medium: some parts inferred; low: key parts assumed"),
};

// The one way any agent estimates a PBI (user decision 2026-10-18): for an agent whose Config grants it, on a task with or
// without a PBI. Every estimate carries human and agent hours; pages show the PBI's or the task's latest estimate from any agent.
export function offersEstimate(agent: AgentDefinition): boolean {
  return agent.capabilities.integrations?.[ESTIMATE_INTEGRATION] === true;
}

export function createEstimateTools(estimate: RunEstimate): ToolDefinition<any>[] {
  return estimate.isOffered ? [estimateTool(estimate)] : [];
}

function estimateTool(estimate: RunEstimate) {
  return defineTool({
    name: ESTIMATE_TOOL,
    annotations: { readOnly: false },
    description: "Record your estimate of the PBI or task: human_hours (a developer alone, without an agent; kept for comparison) and, for each stage still ahead, agent hours and user hours (the user's own time in that stage: answering its questions, reviewing its plan or code, fixing). Call again to replace it. The PBI or task shows the latest estimate any agent recorded; it stays in PowerLoom, never in Azure DevOps.",
    input: INPUT,
    handler: async (input: Input) => {
      // The input is a plain shape, so this rule over two fields is checked here.
      if (!input.stages && input.agent_hours === undefined) {
        return { text: "Not recorded: give stages (agent and user hours for each stage still ahead) or agent_hours.", isError: true };
      }

      const draft = toDraft(input);

      estimate.record(draft);

      return { text: recordedText(draft) };
    },
    replayOnResume: true,
  });
}

function namesEachStageOnce(stages: { stage: string }[]): boolean {
  return new Set(stages.map((entry) => entry.stage)).size === stages.length;
}

function toDraft(input: Input): EstimateDraft {
  const stages = input.stages?.map(toStage) ?? null;

  return {
    humanHours: input.human_hours,
    agentHours: stages ? totalHours(stages.map((entry) => entry.agentHours)) : input.agent_hours!,
    userHours: stages ? totalHours(stages.map((entry) => entry.userHours)) : null,
    stages,
    complexity: input.complexity ?? null,
    confidence: input.confidence ?? null,
    basis: input.basis,
  };
}

function toStage(input: z.infer<typeof STAGE>): EstimateStage {
  return { stage: input.stage, agentHours: input.agent_hours, userHours: input.user_hours };
}

// Rounded to hundredths, so adding fractions doesn't store 0.30000000000000004.
function totalHours(hours: number[]): number {
  return Math.round(hours.reduce((sum, value) => sum + value, 0) * 100) / 100;
}

function recordedText(draft: EstimateDraft): string {
  const userHours = draft.userHours === null ? "" : `, ${draft.userHours} h you`;

  return `Estimate recorded: ${draft.humanHours} h human, ${draft.agentHours} h agent${userHours}.`;
}
