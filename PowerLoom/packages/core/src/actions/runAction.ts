import type { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import { nobodyToAsk } from "./nobodyToAsk";

// Every caller goes through here, so input is validated the same way wherever it comes from (a form, an MCP tool call).
export async function runAction<I, O>(command: Action<I, O>, context: ActionContext, input: unknown): Promise<Outcome<O>> {
  const parsed = command.input.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: inputProblem(parsed.error) };
  }

  // Asked only for a call that would run, once its input holds.
  if (command.needsPersonYes) {
    const yes = await personsYes(command, context);

    if (!yes.ok) {
      return yes;
    }
  }

  return command.run(context, parsed.data);
}

async function personsYes<I, O>(command: Action<I, O>, { actor, approver }: ActionContext): Promise<Outcome<void>> {
  if (actor === "agent") {
    return { ok: false, error: `${command.name} needs a person's yes; approval in agent runs comes with A6.` };
  }

  return approver ? approver.askToRun(command as unknown as Action<unknown, unknown>) : { ok: false, error: nobodyToAsk(command.name) };
}

// The refusal as a person reads it beside a form (run 4528 showed "sandbox.saveSettings: ✖ … → at packageHosts"): a
// command's own check already names the value, a schema check gets its field in front.
export function inputProblem(error: z.ZodError): string {
  const sentences = error.issues.map((issue) => (issue.code === "custom" || issue.path.length === 0 ? issue.message : `${issue.path.join(".")}: ${issue.message}`));

  return [...new Set(sentences)].join(" ");
}
