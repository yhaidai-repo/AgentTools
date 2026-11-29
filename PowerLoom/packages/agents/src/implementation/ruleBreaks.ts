import { scanLines } from "@powerloom/core";
import type { InspectPhase } from "../planning/models/InspectPhase";
import type { PlanningFolder } from "../planning/models/PlanningFolder";
import type { PlanningInspect } from "../planning/models/PlanningInspect";
import type { RuleBreak } from "./models/RuleBreak";

const RULE_ID = /\b(?:RV|GR)-\d+\b/g;
const FINDING_HEADING = /^### ((?:CR|BL|WR|IN)-\d+)\b/;
const SECTION_END = /^#{1,3} /;
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;
const GAPS_BLOCK = /^gaps:[^\n]*\n((?:(?:[ \t-][^\n]*)?(?:\n|$))*)/m;

// Why the build isn't saved: a rule GSD's code review or verification still reports as broken, with no blocking question
// to a person that names it. A fix counts once the report is written again without the finding.
export async function ruleBreakProblem(planning: PlanningFolder, inspect: unknown, askedQuestions: () => Promise<string[]>): Promise<string | null> {
  const found = await openRuleBreaks(planning, inspect);

  if (found.length === 0) {
    return null;
  }

  const asked = new Set(ruleIdsIn((await askedQuestions()).join("\n")));
  const unasked = found.filter((entry) => !asked.has(entry.ruleId));

  if (unasked.length === 0) {
    return null;
  }

  const list = unasked.map((entry) => `${entry.ruleId} (${entry.report} ${entry.finding})`).join(", ");

  return `GSD's reports still name broken code rules: ${list}. Fix each or ask the person: after a fix, run the phase's code review (Skill \`gsd-code-review\`) or verification again so the report no longer lists it; for one that can't be fixed, hand_off a blocking question to a person that names the rule's id.`;
}

async function openRuleBreaks(planning: PlanningFolder, inspect: unknown): Promise<RuleBreak[]> {
  const phases = (inspect as PlanningInspect).phases ?? [];
  const found = await Promise.all(phases.map((phase) => phaseRuleBreaks(planning, phase)));

  return found.flat();
}

async function phaseRuleBreaks(planning: PlanningFolder, phase: InspectPhase): Promise<RuleBreak[]> {
  const review = `${phase.phase_id}-REVIEW.md`;
  const verification = `${phase.phase_id}-VERIFICATION.md`;
  const reviewText = (await planning.read(`phases/${phase.dir}/${review}`)) ?? "";
  const verificationText = (await planning.read(`phases/${phase.dir}/${verification}`)) ?? "";

  return [...reviewBreaks(review, reviewText), ...breaksOf(verification, "gap", gapsOf(verificationText))];
}

function reviewBreaks(report: string, text: string): RuleBreak[] {
  const headings = scanLines(text).filter((line) => !line.fenced && SECTION_END.test(line.text));

  return headings.flatMap((heading, index) => {
    const finding = FINDING_HEADING.exec(heading.text)?.[1];

    return finding ? breaksOf(report, finding, text.slice(heading.start, headings[index + 1]?.start ?? text.length)) : [];
  });
}

function gapsOf(verification: string): string {
  const frontmatter = FRONTMATTER.exec(verification)?.[1] ?? "";

  return GAPS_BLOCK.exec(frontmatter)?.[1] ?? "";
}

function breaksOf(report: string, finding: string, text: string): RuleBreak[] {
  return [...new Set(ruleIdsIn(text))].map((ruleId) => ({ report, finding, ruleId }));
}

function ruleIdsIn(text: string): string[] {
  return text.match(RULE_ID) ?? [];
}
