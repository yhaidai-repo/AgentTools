"use client";

import { useMemo } from "react";
import type { SkillFacts } from "@/app/agents/skills/models/SkillFacts";
import type { SkillProblem } from "@/app/agents/skills/models/SkillProblem";
import type { SkillProblemSeverity } from "@/app/agents/skills/models/SkillProblemSeverity";
import type { SkillTokenCounts } from "@/app/agents/skills/models/SkillTokenCounts";
import { formatTokens } from "@/lib/format";
import { skillProblems } from "@/lib/skillChecks";
import { SKILL_FILE_NAME } from "@/lib/skillParts";
import { SkillCodeView } from "./SkillCodeView";
import { skillTokenCounts } from "./usedFiles";

const SEVERITY_NOUNS: Record<SkillProblemSeverity, string> = { error: "error", warning: "warning", info: "note" };

// The SKILL.md highlighted by loading level, its problems counted above and marked on their lines (user decision
// 2026-11-27); both follow the text as it is typed.
export function SkillSheet({ facts, text, onChange }: { facts: SkillFacts; text: string; onChange?: (text: string) => void }) {
  const problems = useMemo(() => skillProblems({ ...facts, content: text }), [facts, text]);
  const tokens = useMemo(() => skillTokenCounts(text, facts), [facts, text]);

  return (
    <section className="panel skill-sheet">
      <header className="skill-sheet-head">
        <ProblemCount problems={problems} />
        <Legend tokens={tokens} />
      </header>
      <SkillCodeView key={facts.folderName} language="skill" label={SKILL_FILE_NAME} text={text} problems={problems} onChange={onChange} />
    </section>
  );
}

function ProblemCount({ problems }: { problems: SkillProblem[] }) {
  if (problems.length === 0) {
    return <span className="skill-problem-count result-ok">No problems</span>;
  }

  return (
    <span className="skill-problem-count">
      {(Object.keys(SEVERITY_NOUNS) as SkillProblemSeverity[]).map((severity) => <SeverityCount key={severity} severity={severity} count={problems.filter((problem) => problem.severity === severity).length} />)}
    </span>
  );
}

function SeverityCount({ severity, count }: { severity: SkillProblemSeverity; count: number }) {
  if (count === 0) {
    return null;
  }

  return <span className={`skill-severity ${severity}`}>{count} {SEVERITY_NOUNS[severity]}{count === 1 ? "" : "s"}</span>;
}

function Legend({ tokens }: { tokens: SkillTokenCounts }) {
  return (
    <ul className="skill-legend" aria-label="Loading levels, in estimated tokens">
      <li className="level-frontmatter">Frontmatter <small>always loaded · ~{formatTokens(tokens.always)}</small></li>
      <li className="level-body">Body <small>loaded on use · ~{formatTokens(tokens.onUse)}</small></li>
      <li className="level-link">Links <small>read when needed · ~{formatTokens(tokens.linked)}</small></li>
    </ul>
  );
}
