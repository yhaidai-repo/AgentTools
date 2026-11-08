import { z } from "zod";
import type { Command } from "../models/Command";
import type { FlowPosition } from "../models/FlowPosition";
import { flowIdInput } from "./flowInputs";
import { mapOutcome } from "./mapOutcome";

const input = z.object({
  id: flowIdInput,
  position: z.object({ x: z.number().finite(), y: z.number().finite() }).describe("Where the flow's group sits on the Flow app's workspace canvas"),
});

type MoveFlowInput = z.infer<typeof input>;

// The Flow app's drag of a pipeline group: the position isn't part of the definition, so the version and the saved time stay.
export const moveFlowCommand: Command<MoveFlowInput, { id: string; version: number; position: FlowPosition }> = {
  name: "flow.move",
  description: "Place a flow's group on the Flow app's workspace canvas. Only the position changes: the agent nodes, their calls and the version stay, and running executions are not affected. Ask the user where it should go.",
  input,
  async run(context, input) {
    return mapOutcome(await context.powerloom.moveFlow(input.id, input.position), (moved) => moved);
  },
};
