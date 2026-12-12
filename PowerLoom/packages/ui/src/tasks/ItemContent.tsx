import { cleanedProposalBody, factProposalOf } from "@powerloom/core/src/facts/factProposalView";
import { handoffContextOf } from "@powerloom/core/src/handoffs/handoffContextOf";
import { isHumanTaskData } from "@powerloom/core/src/humanTasks";
import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import { isOpen } from "@powerloom/core/src/tasks/items";
import { MarkdownInline } from "../components/MarkdownInline";
import { MarkdownText } from "../components/MarkdownText";
import { PbiLinkedText } from "../components/PbiLinkedText";
import { hasOwnForm } from "../lib/hasOwnForm";
import type { TaskHrefs } from "../models/TaskHrefs";
import { ContextSection } from "./ContextSection";
import { DemonstrationContent } from "./DemonstrationContent";
import { HumanTaskContent } from "./HumanTaskContent";
import { ExternalLink } from "../components/ExternalLink";
import { TestReportContent } from "./TestReportContent";

type ItemRow = ItemDetail["item"];

type ItemData = {
  why?: string;
  options?: string[];
  recommended?: string;
  userDecides?: boolean;
  impact?: string;
  action?: string;
  url?: string;
  goal?: string;
  depth?: number;
  needsWeb?: boolean;
  sources?: string[];
  confidence?: string;
  findings?: string[];
  evidence?: (string | { location: string; note: string })[];
  relevantDocs?: { path: string; why: string }[];
  codeRefs?: { location: string; why: string }[];
  type?: string;
  project?: string;
  default?: string[];
  draft?: string;
  path?: string;
  target?: string;
  source?: string;
  captured?: string;
  createdBy?: string;
  doneWhen?: string;
  repos?: string[];
};

type Render = (item: ItemRow, data: ItemData, editable: boolean, hrefs: TaskHrefs) => React.ReactNode;

const CONTENT: Record<string, Render> = {
  question: QuestionContent,
  human: HumanContent,
  research: ResearchTaskContent,
  "research-result": ResearchResultContent,
  "test-report": TestReportContent,
  "demonstration-result": (item, _data, _editable, hrefs) => <DemonstrationContent item={item} hrefs={hrefs} />,
  finding: FindingContent,
  docs: DocsTaskContent,
};

// The full content of one item, laid out per kind; a task the user created looks the same whatever its kind. `editable`:
// the page shows the task's text as fields (EditTaskForm), so its sections here are left out.
export function ItemContent({ item, hrefs, editable = false }: { item: ItemRow; hrefs: TaskHrefs; editable?: boolean }) {
  const data = (item.data ?? {}) as ItemData;
  const render: Render = data.createdBy === "user" ? UserTaskContent : (CONTENT[item.kind] ?? DetailsContent);

  return <>{render(item, data, editable, hrefs)}<ContextSection text={handoffContextOf(item.data)} hrefs={hrefs} /></>;
}

// A task without text (a review the app queued has only its title and data) has no Details to show.
function DetailsContent(item: ItemRow, _data: ItemData, editable: boolean, hrefs: TaskHrefs) {
  return editable || !item.body ? null : <Section title="Details" text={item.body} hrefs={hrefs} />;
}

// Created on the Tasks page (user decision 2026-10-14): what to do, and the note or repos it works on. Tasks have no
// acceptance criteria since plan AB; a finished task from before keeps its stored ones as history.
function UserTaskContent(item: ItemRow, data: ItemData, editable: boolean, hrefs: TaskHrefs) {
  const oldDoneWhen = isOpen(item) ? undefined : data.doneWhen ?? data.goal;

  return (
    <>
      {!editable && <Section title="Description" text={item.body} hrefs={hrefs} />}
      {!editable && oldDoneWhen && <Section title="Done when (old)" text={oldDoneWhen} hrefs={hrefs} />}
      {data.path && <p>Note: <code>{data.path}</code></p>}
      {data.repos && data.repos.length > 0 && <p>Repositories: {data.repos.join(", ")}</p>}
    </>
  );
}

const FACT_HINT = "A fact is a short claim proven right. Agents trust Current facts, so only you confirm one.";

function QuestionContent(item: ItemRow, data: ItemData, _editable: boolean, hrefs: TaskHrefs) {
  if (factProposalOf(data)) {
    return <FactProposalContent item={item} hrefs={hrefs} />;
  }

  return (
    <>
      {data.userDecides && <p className="muted"><strong>You decide:</strong> Auto doesn't answer this question.</p>}
      <Section title="Question" text={item.body} hrefs={hrefs} />
      <Section title="Why it matters" text={data.why} hrefs={hrefs} />
      {!hasOwnForm(data) && <Bullets title="Options" items={data.options?.map((option) => withRecommended(option, data.recommended))} />}
      {data.url && <p>Linked document: <ExternalLink href={data.url}>{data.url}</ExternalLink>. Upload its content below to answer.</p>}
    </>
  );
}

function FactProposalContent({ item, hrefs }: { item: ItemRow; hrefs: TaskHrefs }) {
  return (
    <>
      <Section title="Claim" text={cleanedProposalBody(item.body)} hrefs={hrefs} />
      <p className="muted">{FACT_HINT}</p>
    </>
  );
}

// Agents' tasks are structured since 2026-10-05; older ones and the app's own document tasks are free text, markdown too.
function HumanContent(item: ItemRow, _data: ItemData, _editable: boolean, hrefs: TaskHrefs) {
  return isHumanTaskData(item.data) ? <HumanTaskContent data={item.data} withSteps={!isOpen(item)} hrefs={hrefs} /> : <HumanTaskText text={item.body} hrefs={hrefs} />;
}

function HumanTaskText({ text, hrefs }: { text: string | null; hrefs: TaskHrefs }) {
  return (
    <>
      <h2>Task</h2>
      {text ? <MarkdownText text={text} hrefs={hrefs} /> : <p className="muted">–</p>}
    </>
  );
}

function ResearchTaskContent(item: ItemRow, data: ItemData, editable: boolean, hrefs: TaskHrefs) {
  return (
    <>
      {data.needsWeb && <p className="result-error">Needs web research: research runs it only with web access on (its Config page).</p>}
      {!editable && <Section title="Question" text={item.body} hrefs={hrefs} />}
      {!editable && <Section title="Goal" text={data.goal ?? data.why} hrefs={hrefs} />}
      {data.needsWeb && <Bullets title="Suggested sources" items={data.sources} />}
      <p className="muted">Depth {data.depth ?? 1} · attempts {item.attempts}</p>
    </>
  );
}

function ResearchResultContent(item: ItemRow, data: ItemData, _editable: boolean, hrefs: TaskHrefs) {
  return (
    <>
      <Section title="Conclusion" text={item.body} hrefs={hrefs} />
      <p>Confidence: <strong>{data.confidence ?? "–"}</strong></p>
      <Bullets title="Findings" items={data.findings} />
      <Bullets title="Evidence" items={data.evidence?.map(evidenceLine)} />
      <Bullets title="For design: docs" items={data.relevantDocs?.map((doc) => `${doc.path}: ${doc.why}`)} />
      <Bullets title="For design: code" items={data.codeRefs?.map((ref) => `${ref.location}: ${ref.why}`)} />
    </>
  );
}

// A finding of the template (finding, impact, suggested action, evidence) or, from before it, the one text.
function FindingContent(item: ItemRow, data: ItemData, _editable: boolean, hrefs: TaskHrefs) {
  const hasTemplate = Boolean(data.impact || data.action);
  const evidence = (data.evidence ?? []).map(evidenceLine);

  return (
    <>
      <p>{data.type === "issue" ? "Known issue" : "Open question"} for <strong>{data.project ?? "–"}</strong></p>
      <Section title={hasTemplate ? "Finding" : data.type === "issue" ? "Issue" : "Question"} text={item.body} hrefs={hrefs} />
      {data.impact && <Section title="Impact" text={data.impact} hrefs={hrefs} />}
      {data.action && <Section title="Suggested action" text={data.action} hrefs={hrefs} />}
      {evidence.length > 0 && <Bullets title="Evidence" items={evidence} />}
      <OptionalBullets title="Default" items={data.default} />
      <OptionalBullets title="Options" items={data.options} />
    </>
  );
}

// A research result's evidence is `location: note` entries; a finding's is references or links as plain text.
function evidenceLine(entry: string | { location: string; note: string }): string {
  return typeof entry === "string" ? entry : `${entry.location}: ${entry.note}`;
}

function withRecommended(option: string, recommended: string | undefined): string {
  return option === recommended ? `${option} **(recommended)**` : option;
}

function DocsTaskContent(_item: ItemRow, data: ItemData) {
  return (
    <>
      <h2>Draft</h2>
      <p><code>{data.path ?? data.draft ?? "–"}</code> → {data.project ?? "–"}{data.target ? ` (${data.target})` : ""}</p>
      <p className="muted">Captured {data.captured ?? "–"} · source: {data.source ?? "–"}</p>
    </>
  );
}

function Section({ title, text, hrefs }: { title: string; text: string | null | undefined; hrefs: TaskHrefs }) {
  return (
    <>
      <h2>{title}</h2>
      {text ? <div className="text-block"><PbiLinkedText text={text} hrefs={hrefs} /></div> : <p className="muted">–</p>}
    </>
  );
}

function OptionalBullets({ title, items }: { title: string; items: string[] | undefined }) {
  return items && items.length > 0 ? <Bullets title={title} items={items} /> : null;
}

function Bullets({ title, items }: { title: string; items: string[] | undefined }) {
  return (
    <>
      <h2>{title}</h2>
      {items && items.length > 0 ? <ul>{items.map((entry, index) => <li key={index}><MarkdownInline text={entry} /></li>)}</ul> : <p className="muted">None.</p>}
    </>
  );
}
