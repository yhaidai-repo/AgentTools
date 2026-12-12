import { sourceLabel } from "@powerloom/core/src/humanTasks";
import type { HumanTaskData } from "@powerloom/core/src/models/HumanTaskData";
import type { HumanTaskStep } from "@powerloom/core/src/models/HumanTaskStep";
import { stepTargetSummary } from "@powerloom/core/src/stepTargets/stepTargetSummary";
import { CopyButton } from "../components/CopyButton";
import { MarkdownText } from "../components/MarkdownText";
import type { MentionHrefs } from "../models/MentionHrefs";

const QUERY_LANGUAGES: Record<string, string> = { kql: "KQL", "cosmos-sql": "Cosmos SQL", sql: "SQL" };

// A structured human task (user decision 2026-10-05): why a person must do it and what it solves first, then each step
// with its resource, the query ready to copy, and what to report back. While the task is open the steps live in the
// answer form instead, one card per step with its answer field (user decision 2026-10-18), so they show once. Agents write
// these fields as markdown, so they show formatted (user report 2026-10-25: raw symbols and lost line breaks).
export function HumanTaskContent({ data, withSteps, hrefs }: { data: HumanTaskData; withSteps: boolean; hrefs: MentionHrefs }) {
  return (
    <>
      <h2>Why</h2>
      <MarkdownText text={data.why} hrefs={hrefs} />
      <h2>Solves</h2>
      <MarkdownText text={data.solves} hrefs={hrefs} />
      {withSteps && <h2>Steps</h2>}
      {withSteps && (
        <ol className="human-steps">
          {data.steps.map((step, index) => <li key={index}><StepView step={step} hrefs={hrefs} /></li>)}
        </ol>
      )}
    </>
  );
}

// `showChanges` is off where the step's own control says what it changes.
export function StepView({ step, hrefs, showChanges = true }: { step: HumanTaskStep; hrefs: MentionHrefs; showChanges?: boolean }) {
  return (
    <>
      <MarkdownText text={step.action} hrefs={hrefs} className="step-action" />
      <p className="muted">{sourceLabel(step.source)}: {step.resource}{step.timeRange ? ` · ${step.timeRange}` : ""}</p>
      {step.target && showChanges && <MarkdownText text={`**Changes:** ${stepTargetSummary(step.target)}`} hrefs={hrefs} />}
      {step.query && (
        <div className="query-block">
          <div className="actions">
            <span className="chip">{QUERY_LANGUAGES[step.query.language] ?? step.query.language}</span>
            <CopyButton text={step.query.text} />
          </div>
          <pre><code>{step.query.text}</code></pre>
        </div>
      )}
      <MarkdownText text={`**Report back:** ${step.reportBack}`} hrefs={hrefs} />
    </>
  );
}
