import { postFactRedate, postFactStale, postFactUnchecked } from "../facts/postFactChange";
import type { PowerLoomAnswer } from "../models/PowerLoomAnswer";
import type { FactDecision } from "./models/FactDecision";

const CURRENT = "Current";
const CHANGED_MEANWHILE = 409;

// The run's fact decisions, sent to PowerLoom's API one by one (the register note, the fact's finding and the decision record have one writer,
// and this side writes none of them). Each call names the status the review read (Current): a fact another run changed meanwhile comes back as
// a 409, is skipped and logged, and is offered again by the next run. Any refusal, or no answer at all, is a line in the run's outputs and never
// fails the run after its notes were written. Returns the run's output lines.
export async function applyFactDecisions(powerloomUrl: string, taskId: string, runId: number, decisions: FactDecision[]): Promise<string[]> {
  const outputs: string[] = [];

  for (const decision of decisions) {
    outputs.push(await applyFactDecision(powerloomUrl, taskId, runId, decision));
  }

  return outputs;
}

async function applyFactDecision(powerloomUrl: string, taskId: string, runId: number, decision: FactDecision): Promise<string> {
  const answer = await sendDecision(powerloomUrl, taskId, runId, decision);
  const fact = `fact ${decision.vault}/${decision.path} ${decision.id}`;

  if (answer.ok) {
    return `${fact} ${answer.value}`;
  }

  return answer.status === CHANGED_MEANWHILE ? skippedLine(fact, answer.error) : `${fact} not changed: ${answer.error}`;
}

function skippedLine(fact: string, reason: string): string {
  console.warn(`vault review: ${fact} skipped, it changed meanwhile: ${reason}`);

  return `${fact} skipped, changed meanwhile: ${reason}`;
}

async function sendDecision(powerloomUrl: string, taskId: string, runId: number, decision: FactDecision): Promise<PowerLoomAnswer<string>> {
  const { path, id } = decision;

  if (decision.action === "holds") {
    return described(await postFactRedate(powerloomUrl, decision.vault, { path, id, expectedStatus: CURRENT }), (changed) => `re-dated to ${changed.recheckAfter}`);
  }

  if (decision.action === "unchecked") {
    return described(await postFactUnchecked(powerloomUrl, decision.vault, { path, id, reasons: decision.reasons, runId }), () => "not checked");
  }

  return described(await postFactStale(powerloomUrl, decision.vault, staleChange(taskId, runId, decision)), () => "stale, finding raised");
}

function staleChange(taskId: string, runId: number, decision: FactDecision) {
  const { impact, suggestedAction, evidence } = decision.finding!;

  return { path: decision.path, id: decision.id, reason: decision.reasons, finding: { impact, suggestedAction, evidence }, expectedStatus: CURRENT, runId, taskId };
}

function described<T>(answer: PowerLoomAnswer<T>, describe: (value: T) => string): PowerLoomAnswer<string> {
  return answer.ok ? { ok: true, value: describe(answer.value) } : answer;
}
