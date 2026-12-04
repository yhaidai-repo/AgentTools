import type { TestCaseLastResult } from "../models/TestCaseLastResult";
import type { TestCaseVerdict } from "../models/TestCaseVerdict";

const VERDICTS: readonly string[] = ["pass", "fail", "blocked", "not_run"];
const RUN = /^RUN-\d+$/;
const BUG = /^bug (.+)$/;

// The value of a `- Last result:` line: `<verdict> · <date> · <build> · RUN-<n>[ · bug <id>]`, or `none`. A line that doesn't read so is no result.
export function parseTestCaseLastResult(value: string): TestCaseLastResult | null {
  const parts = value.split(" · ").map((part) => part.trim());
  const bug = BUG.exec(parts[parts.length - 1])?.[1] ?? null;
  const body = bug === null ? parts : parts.slice(0, -1);
  const runId = body[body.length - 1];

  if (body.length < 4 || !VERDICTS.includes(body[0]) || !RUN.test(runId)) {
    return null;
  }

  return { verdict: body[0] as TestCaseVerdict, date: body[1], build: body.slice(2, -1).join(" · "), runId, bug };
}
