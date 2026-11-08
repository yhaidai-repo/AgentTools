import type { AgentResult } from "@powerloom/core/src/models/AgentResult";
import type { ResultQuestion } from "@powerloom/core/src/models/ResultQuestion";
import type { refinement } from "@powerloom/db";
import { MarkdownInline } from "../components/MarkdownInline";
import { TitledList } from "../components/TitledList";
import type { RefinementDetailsView } from "../models/RefinementDetailsView";
import type { TaskHrefs } from "../models/TaskHrefs";
import { ItemContent } from "../tasks/ItemContent";
import { BuildSection } from "./BuildSection";
import { DesignSection } from "./DesignSection";
import { EstimateLine } from "./EstimateLine";
import { PlanSection } from "./PlanSection";
import { RefinementDetailsLine } from "./RefinementDetailsLine";
import { ReviewBody } from "./ReviewBody";
import { RunResultBody } from "./RunResultBody";

type RefinementRow = typeof refinement.$inferSelect;

// One result version's content, laid out per kind; the result block folds it, the full page shows it whole. A research
// result starts with the question it answers, unless its own task's page already shows it (withQuestion false).
export function ResultBody({ result, hrefs, withQuestion = true }: { result: AgentResult; hrefs: TaskHrefs; withQuestion?: boolean }) {
  if (result.kind === "refinement") {
    return <RefinementBody row={result.row} hrefs={hrefs} />;
  }

  if (result.kind === "plan") {
    return <PlanSection plan={result.row.plan} />;
  }

  if (result.kind === "build") {
    return <BuildSection build={result.row.build} />;
  }

  if (result.kind === "design") {
    return <DesignSection design={result.row} />;
  }

  if (result.kind === "estimate") {
    return <EstimateLine estimate={result.row} />;
  }

  if (result.kind === "review") {
    return <ReviewBody review={result.row} hrefs={hrefs} />;
  }

  if (result.kind === "run") {
    return <RunResultBody row={result.row} />;
  }

  return (
    <>
      {withQuestion && result.question && <QuestionLine question={result.question} />}
      <ItemContent item={result.row} hrefs={hrefs} />
    </>
  );
}

function QuestionLine({ question }: { question: ResultQuestion }) {
  return (
    <div className="result-question">
      <p><strong>Question:</strong> <MarkdownInline text={question.question} /></p>
      {question.goal && <p><strong>Goal:</strong> <MarkdownInline text={question.goal} /></p>}
    </div>
  );
}

function RefinementBody({ row, hrefs }: { row: RefinementRow; hrefs: TaskHrefs }) {
  return (
    <>
      <p><MarkdownInline text={row.summary} /></p>
      <RefinementDetailsLine adoId={row.pbiId} details={row.details as RefinementDetailsView | null} hrefs={hrefs} />
      <TitledList title="In scope" items={row.scopeIn} />
      <TitledList title="Out of scope" items={row.scopeOut} />
      <TitledList title="Acceptance criteria gaps" items={row.acGaps.map((gap) => `${gap.gap} → ${gap.suggestion}`)} />
      <TitledList title="Dependencies" items={row.dependencies} />
      <TitledList title="Assumptions" items={row.assumptions} />
    </>
  );
}
