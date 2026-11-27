import { z } from "zod";
import type { ActionInfo } from "../models/ActionInfo";
import { ACTIONS } from "./actionRegistry";

// What a caller needs to pick and call a command: its name, what it does and its input as JSON Schema (what a caller
// sends, before defaults and transforms).
export function describeActions(): ActionInfo[] {
  return ACTIONS.map((command) => ({
    name: command.name,
    description: command.description,
    input: z.toJSONSchema(command.input, { io: "input", unrepresentable: "any" }),
  }));
}
