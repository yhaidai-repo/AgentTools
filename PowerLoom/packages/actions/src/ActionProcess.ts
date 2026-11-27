import { stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import type { Outcome } from "@powerloom/action-sdk/protocol";
import { DeclaredCalls } from "./DeclaredCalls";
import { denoArguments } from "./denoArguments";
import { hostProblem } from "./hostProblem";
import { InvokeGuard } from "./InvokeGuard";
import { INVOKE_GRACE_MILLISECONDS, MAX_INVOKES } from "./limits";
import type { ActionCall } from "./models/ActionCall";
import type { ActionHost } from "./models/ActionHost";
import type { ActionProcessOptions } from "./models/ActionProcessOptions";
import type { ActionRun } from "./models/ActionRun";
import type { ActionRunOptions } from "./models/ActionRunOptions";
import type { ActionScript } from "./models/ActionScript";
import type { PreparedCall } from "./models/PreparedCall";
import type { ScriptFolder } from "./models/ScriptFolder";
import { Redactor } from "./Redactor";
import { ScriptConversation } from "./ScriptConversation";
import { ScriptLog } from "./ScriptLog";
import { scriptProblem } from "./scriptProblem";
import { ScriptProcess } from "./ScriptProcess";
import { withinTimeLimit } from "./withinTimeLimit";
import { withScriptFolder } from "./withScriptFolder";

export class ActionProcess {
  constructor(
    private readonly host: ActionHost,
    private readonly options: ActionProcessOptions = {},
  ) {}

  async run(script: ActionScript, call: ActionCall, options: ActionRunOptions = {}): Promise<ActionRun> {
    const problem = scriptProblem(script, (host) => this.problemWithHost(host));

    if (problem !== null) {
      return notStarted(problem);
    }

    const secrets = await this.secretsNamed(script.declares.secrets);

    if (!secrets.ok) {
      return notStarted(secrets.error);
    }

    const redactor = new Redactor([...(await this.host.redactionValues()), ...Object.values(secrets.value)]);
    const prepared = { script, call, secrets: secrets.value, redactor, maxInvokes: options.maxInvokes ?? MAX_INVOKES, onStarted: options.onStarted };

    return withScriptFolder(this.options.tempRoot ?? tmpdir(), (folder) => this.runIn(folder, prepared));
  }

  /** A method of its own so that tests, which serve on this machine, can override it. */
  protected problemWithHost(host: string): string | null {
    return hostProblem(host);
  }

  private async secretsNamed(names: string[]): Promise<Outcome<Record<string, string>>> {
    const answers = await Promise.all(names.map((name) => this.secretNamed(name)));
    const errors = answers.flatMap((answer) => (answer.ok ? [] : [answer.error]));

    if (errors.length > 0) {
      return { ok: false, error: errors.join(" ") };
    }

    return { ok: true, value: Object.fromEntries(answers.flatMap((answer) => (answer.ok ? [answer.value] : []))) };
  }

  private async secretNamed(name: string): Promise<Outcome<[string, string]>> {
    const answer = await this.host.secretValue(name);

    return answer.ok ? { ok: true, value: [name, answer.value] } : { ok: false, error: `Secret "${name}": ${answer.error}` };
  }

  private async runIn(folder: ScriptFolder, { script, call, secrets, redactor, maxInvokes, onStarted }: PreparedCall): Promise<ActionRun> {
    const args = denoArguments(script, this.options.maxHeapMegabytes);
    const deno = await ScriptProcess.start(this.options.denoPath ?? "deno", args, folder);
    const log = new ScriptLog();
    const guard = new InvokeGuard(this.host, script.declares, redactor, log, maxInvokes);
    const calls = new DeclaredCalls(this.host, call.context, guard, redactor);
    const conversation = new ScriptConversation(deno, calls, log);
    let outcome: Outcome<unknown>;

    try {
      const start = await startOf(script, onStarted);

      outcome = start.ok ? await withinTimeLimit(script.timeoutSeconds, conversation.hold(call, secrets)) : start;
    } finally {
      await end(deno, calls);
    }

    return redactedRun(redactor, namingInterrupted(outcome, calls.interrupted), log.text(), deno);
  }
}

// The process runs but has no call yet. Deno starts without its script too, so a build that is gone is told apart here,
// before the caller takes the call as started.
async function startOf(script: ActionScript, onStarted: ActionRunOptions["onStarted"]): Promise<Outcome<void>> {
  if (!(await isFile(script.bundlePath))) {
    return { ok: false, error: "The action's built script is gone: load the vault's actions again (actions_list), then call it again." };
  }

  return (await onStarted?.()) ?? { ok: true, value: undefined };
}

async function isFile(path: string): Promise<boolean> {
  return stat(path).then((found) => found.isFile(), () => false);
}

async function end(deno: ScriptProcess, calls: DeclaredCalls): Promise<void> {
  // Closed first, so the running actions hear of the failure at once and no further one starts.
  const closed = calls.close(INVOKE_GRACE_MILLISECONDS);

  await deno.stop();
  await closed;
}

function namingInterrupted(outcome: Outcome<unknown>, interrupted: string[]): Outcome<unknown> {
  if (outcome.ok || interrupted.length === 0) {
    return outcome;
  }

  return { ok: false, error: `${outcome.error} A built-in call may still have completed: ${interrupted.join(", ")}.` };
}

function notStarted(error: string): ActionRun {
  return { outcome: { ok: false, error }, log: "", stderr: "" };
}

function redactedRun(redactor: Redactor, outcome: Outcome<unknown>, log: string, deno: ScriptProcess): ActionRun {
  const stderr = deno.stderr.text();

  return {
    outcome: redactor.outcome(outcome),
    log: redactor.text(log),
    stderr: deno.stderr.truncated ? redactor.cutText(stderr) : redactor.text(stderr),
  };
}
