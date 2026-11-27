import type { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";

// Every caller goes through here, so input is validated the same way wherever it comes from (a form, an MCP tool call).
export async function runAction<I, O>(command: Action<I, O>, context: ActionContext, input: unknown): Promise<Outcome<O>> {
  // Nothing asks a person yet, so no caller may run such an action.
  if (command.needsPersonYes) {
    return { ok: false, error: `${command.name} needs a person's yes; approval comes with A6.` };
  }

  const parsed = command.input.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: inputProblem(parsed.error) };
  }

  return command.run(context, parsed.data);
}

// The refusal as a person reads it beside a form (run 4528 showed "sandbox.saveSettings: ✖ … → at packageHosts"): a
// command's own check already names the value, a schema check gets its field in front.
export function inputProblem(error: z.ZodError): string {
  const sentences = error.issues.map((issue) => (issue.code === "custom" || issue.path.length === 0 ? issue.message : `${issue.path.join(".")}: ${issue.message}`));

  return [...new Set(sentences)].join(" ");
}
