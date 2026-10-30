import type { z } from "zod";
import type { Command } from "../models/Command";
import type { CommandContext } from "../models/CommandContext";
import type { Outcome } from "../models/Outcome";

// Every caller goes through here, so input is validated the same way wherever it comes from (a form, an MCP tool call).
export async function runCommand<I, O>(command: Command<I, O>, context: CommandContext, input: unknown): Promise<Outcome<O>> {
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
