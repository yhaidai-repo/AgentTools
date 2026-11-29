import type { HandOver } from "./models/HandOver";

const PERSON_TASK = "hand_off to `person`, item task, intent review, gate none, titled to review the branch, push it and open the pull request; PowerLoom adds the branch, the worktree and the pull request description to the task.";
const PERSON_STEPS = "Steps: review the branch's one commit in the worktree; one step per open UAT item (what to test, where, what to report back); push the branch and open the pull request.";

/** How the run is told to hand its build over, in its first message and once the build is saved. */
export function handOverInstructions(handOver: HandOver): string {
  const steps = handOver.nextSteps.map((kind) => stepInstruction(handOver, kind));

  if (!handOver.toPerson) {
    return [...steps, "Don't hand the branch to a person: the run's approval is auto and PowerLoom refuses it."].join(" ");
  }

  if (handOver.personWaitsFor) {
    return [...steps, `Then ${PERSON_TASK} ${PERSON_STEPS}`, waitInstruction(handOver, handOver.personWaitsFor)].join(" ");
  }

  return [PERSON_TASK, PERSON_STEPS, ...steps.map((step) => `Also: ${step}`)].join(" ");
}

function stepInstruction(handOver: HandOver, kind: string): string {
  const earlier = handOver.handedOn.get(kind);

  return earlier
    ? `An earlier run already handed the work to \`${kind}\` (${earlier}): don't hand off to it again.`
    : `hand_off to \`${kind}\` with intent continue: the package says what you built, the branch and what is still open, the open UAT items among it.`;
}

function waitInstruction(handOver: HandOver, kind: string): string {
  const earlier = handOver.handedOn.get(kind);
  const reference = earlier ? `blocked_by: ["${earlier}"]` : `depends_on: ["new:<n>"], n being your hand-off to \`${kind}\``;

  return `The person publishes after the ${kind}: give their task ${reference}.`;
}
