import type { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import type { PersonsYes } from "../models/PersonsYes";
import { nobodyToAsk } from "./nobodyToAsk";

// Every caller goes through here, so input is validated the same way wherever it comes from (a form, an MCP tool call).
export async function runAction<I, O>(command: Action<I, O>, context: ActionContext, input: unknown): Promise<Outcome<O>> {
  const parsed = command.input.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: inputProblem(parsed.error) };
  }

  // Asked only for a call that would run, once its input holds.
  if (asksPerson(command, context)) {
    const yes = await personsYes(command, context, parsed.data);

    return yes.ok ? runApproved(command, context, parsed.data, yes.value) : yes;
  }

  return command.run(context, parsed.data);
}

function asksPerson<I, O>(command: Action<I, O>, context: ActionContext): boolean {
  return command.needsPersonYes === true || (command.needsPersonYesOutsideRuns === true && context.run === undefined);
}

async function personsYes<I, O>(command: Action<I, O>, { approver }: ActionContext, input: I): Promise<Outcome<PersonsYes>> {
  return approver ? approver.askToRun(command as unknown as Action<unknown, unknown>, input) : { ok: false, error: nobodyToAsk(command.name) };
}

// A user action takes the yes once its script's process runs, so a start that fails doesn't use it up; any other starts at once.
async function runApproved<I, O>(command: Action<I, O>, context: ActionContext, input: I, yes: PersonsYes): Promise<Outcome<O>> {
  if (command.takesPersonsYes) {
    return command.run({ ...context, takePersonsYes: () => yes.take() }, input);
  }

  const taken = await yes.take();

  return taken.ok ? command.run(context, input) : taken;
}

// The refusal as a person reads it beside a form (run 4528 showed "sandbox.saveSettings: ✖ … → at packageHosts"): a
// command's own check already names the value, a schema check gets its field in front.
export function inputProblem(error: z.ZodError): string {
  const sentences = error.issues.map((issue) => (issue.code === "custom" || issue.path.length === 0 ? issue.message : `${issue.path.join(".")}: ${issue.message}`));

  return [...new Set(sentences)].join(" ");
}
