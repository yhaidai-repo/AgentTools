import type { CheckFinding } from "./models/CheckFinding";

/** What a finding is, apart from where in the file it sits: a line shifts when code is added above it. */
export function findingKey(finding: CheckFinding): string {
  return [finding.path, finding.id, finding.message].join("\u0000");
}

/** The head findings the base does not have (counted per path, rule and message, so a shifted line is the same finding and a second copy of one is new), in head order, errors first. */
export function addedFindings(head: CheckFinding[], base: CheckFinding[]): CheckFinding[] {
  const baseCounts = countsOf(base);
  const added = head.filter((finding) => !isInBase(finding, baseCounts));

  return [...added.filter((finding) => finding.severity === "error"), ...added.filter((finding) => finding.severity !== "error")];
}

function isInBase(finding: CheckFinding, remaining: Map<string, number>): boolean {
  const key = findingKey(finding);
  const left = remaining.get(key) ?? 0;

  if (left === 0) {
    return false;
  }

  remaining.set(key, left - 1);

  return true;
}

function countsOf(findings: CheckFinding[]): Map<string, number> {
  const counts = new Map<string, number>();

  for (const finding of findings) {
    counts.set(findingKey(finding), (counts.get(findingKey(finding)) ?? 0) + 1);
  }

  return counts;
}

/** The same finding printed twice (MSBuild lists every warning again in its summary) is one. */
export function withoutRepeats(findings: CheckFinding[]): CheckFinding[] {
  const seen = new Set<string>();

  return findings.filter((finding) => isFirstSeen(seen, JSON.stringify([finding.path, finding.id, finding.message, finding.line, finding.severity])));
}

function isFirstSeen(seen: Set<string>, key: string): boolean {
  const wasSeen = seen.has(key);

  seen.add(key);

  return !wasSeen;
}
