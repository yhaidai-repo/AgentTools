import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { forecastWorkScheduleAction, readWorkScheduleAction, saveWorkScheduleAction, type ActionContext } from "@powerloom/core";
import { actionToolOf } from "../actionTool";
import { offersSchedule } from "./scheduleIntegration";

export function createScheduleReadTools(agent: AgentDefinition, context: ActionContext): ToolDefinition<any>[] {
  return offersSchedule(agent) ? [actionToolOf(readWorkScheduleAction, context)] : [];
}

/** The forecast and the save of a run: each writes the run's pending estimate first (`writeEstimate`), so it counts. */
export function createSchedulePlanTools(agent: AgentDefinition, context: ActionContext, writeEstimate: () => Promise<void>): ToolDefinition<any>[] {
  if (!offersSchedule(agent)) {
    return [];
  }

  return [forecastWorkScheduleAction, saveWorkScheduleAction].map((action) => writingEstimateFirst(actionToolOf(action, context), writeEstimate));
}

// PowerLoom forecasts from the stored estimates, and a run's own is otherwise stored only when the run ends. So even the
// forecast isn't a read-only tool.
function writingEstimateFirst(tool: ToolDefinition<any>, writeEstimate: () => Promise<void>): ToolDefinition<any> {
  return {
    ...tool,
    annotations: { readOnly: false },
    handler: async (input, call) => {
      await writeEstimate();

      return tool.handler(input, call);
    },
  };
}
