const SETTLED_HEADING = /^#{1,6}\s*(settled|decided|don'?t re-?ask)/i;
const ANY_HEADING = /^#{1,6}\s/;
const BULLET = /^\s*[-*]\s/;
const SOURCE = /\b(Q|HT)-\d+-\d+\b|\bPBI\b|\bAC ?\d+\b|\bATT-\d+\b/;
const ASSUMPTION = /assum|\(inferred\)/i;
const SHOWN_LENGTH = 60;

// A point is settled only when a person's answer or a source of the PBI decided it; anything else is an assumption (KI-064).
export function settledProblems(body: string): string[] {
  return settledBullets(body.split(/\r?\n/)).filter((bullet) => !isSourced(bullet)).map(unsourcedProblem);
}

function settledBullets(lines: string[]): string[] {
  const bullets: string[] = [];
  let inSettled = false;

  for (const line of lines) {
    inSettled = ANY_HEADING.test(line) ? SETTLED_HEADING.test(line) : inSettled;

    if (inSettled && BULLET.test(line)) {
      bullets.push(line.trim());
    }
  }

  return bullets;
}

function isSourced(bullet: string): boolean {
  return SOURCE.test(bullet) && !ASSUMPTION.test(bullet);
}

function unsourcedProblem(bullet: string): string {
  return `package point "${bullet.slice(0, SHOWN_LENGTH)}" is under Settled with no source (an answered Q-/HT- id, PBI, AC <n> or ATT-<n>) or is an assumption: move it under Assumptions`;
}
