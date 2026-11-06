import { attachmentRef, isEditableTask, isHumanTaskData, type FindingData } from "@powerloom/core";
import { ACCEPTED_EXTENSIONS } from "@powerloom/attachments";
import Link from "next/link";
import { MarkdownBlock } from "@/components/MarkdownBlock";
import { attachmentPath, isOpen, itemPath, takesFiles } from "@/lib/items";
import type { ItemDetail } from "@/lib/pbiDetail";
import { writtenNotes } from "@/lib/writtenNotes";
import { DocLink } from "../vault/DocLink";
import { AttachTaskFilesForm } from "./AttachTaskFilesForm";
import { CloseItemForm } from "./CloseItemForm";
import { EditTaskForm } from "./EditTaskForm";
import { ItemHeader } from "./ItemHeader";
import { FindingForm } from "./FindingForm";
import { HandoffSection } from "./HandoffSection";
import { StepView } from "./HumanTaskContent";
import { ItemContent } from "./ItemContent";
import { TaskEstimateSection } from "./TaskEstimateSection";
import { TaskNotesForm } from "./TaskNotesForm";
import { TaskResultSets } from "./TaskResultSets";

const ACCEPT = ACCEPTED_EXTENSIONS.join(",");

// One item's page, under its PBI or (for items without one) under Tasks; `chosen` is the result version in its URL.
export function ItemView({ detail, chosen }: { detail: ItemDetail; chosen: string | undefined }) {
  const { item } = detail;

  return (
    <>
      <ItemHeader detail={detail} />
      {item.status === "deleted" && <p className="result-error">Deleted: hidden everywhere; agents won&apos;t create it again.</p>}
      <EditTask detail={detail} />
      {showsHandoff(item) && <HandoffSection item={item} />}
      <ItemContent item={item} editable={isEditableTask(item)} />
      <TaskNotes detail={detail} />
      <TaskFiles detail={detail} />
      <AgentResult detail={detail} />
      <TaskEstimateSection estimate={detail.estimate} />
      <DocsResult detail={detail} />
      <TaskResultSets detail={detail} chosen={chosen} />
      <Findings detail={detail} />
      <Resolution detail={detail} />
    </>
  );
}

// A structured human task shows its fields, not its body, which is where a hand-off's package is written; the other
// kinds (a question, a free-text task) show the body with the package in it.
function showsHandoff(item: ItemDetail["item"]): boolean {
  return item.kind === "human" && isHumanTaskData(item.data);
}

// An agent task's text as fields, while it isn't running (user decision 2026-10-26); the criteria are `doneWhen`, or
// `goal` on tasks older than the field. ItemContent leaves those sections out then.
function EditTask({ detail }: { detail: ItemDetail }) {
  const { item } = detail;
  const data = (item.data ?? {}) as { doneWhen?: string; goal?: string };

  if (!isEditableTask(item)) {
    return null;
  }

  return <EditTaskForm adoId={item.pbiId} itemId={item.id} path={itemPath(item)} text={{ title: item.title, description: item.body ?? "", acceptanceCriteria: data.doneWhen ?? data.goal ?? "" }} />;
}

// A test task's own notes (user decision 2026-10-21): editable at any time, read by the agent on every run.
function TaskNotes({ detail }: { detail: ItemDetail }) {
  const { item } = detail;

  if (item.kind !== "test") {
    return null;
  }

  return (
    <>
      <h2>My notes</h2>
      <p className="hint">The test agent reads these on every run: test data, the environment, cases to check first.</p>
      <TaskNotesForm itemId={item.id} path={itemPath(item)} text={((item.data ?? {}) as { userNotes?: string }).userNotes ?? ""} />
    </>
  );
}

// An agent task's files (user decision 2026-11-06): added while it is still to do, read by its agent on its next run.
function TaskFiles({ detail }: { detail: ItemDetail }) {
  const { item, attachments } = detail;

  if (item.assignee === "human" || item.status === "deleted") {
    return null;
  }

  if (attachments.length === 0 && !takesFiles(item)) {
    return null;
  }

  return (
    <>
      <h2>Files</h2>
      <AttachmentList item={item} attachments={attachments} />
      {takesFiles(item) && <AttachTaskFilesForm adoId={item.pbiId} itemId={item.id} accept={ACCEPT} />}
    </>
  );
}

function AttachmentList({ item, attachments }: { item: ItemDetail["item"]; attachments: ItemDetail["attachments"] }) {
  if (attachments.length === 0) {
    return null;
  }

  return (
    <ul>
      {attachments.map((entry) => <li key={entry.id}><a href={attachmentPath(item, entry.id)}>{attachmentRef(entry.id)} {entry.fileName}</a></li>)}
    </ul>
  );
}

// An agent task that ran without a PBI (a task created on the Tasks page) keeps its result as its resolution, in
// Markdown (Better Research's no-PBI path); a PBI task's results are separate items, shown by Results.
function AgentResult({ detail }: { detail: ItemDetail }) {
  const { item } = detail;

  if (item.assignee === "human" || item.kind === "docs" || !item.resolution) {
    return null;
  }

  return (
    <section className="card result-section">
      <h2>Result · {item.status}</h2>
      <MarkdownBlock text={item.resolution} />
    </section>
  );
}

// A docs task's result (user, 2026-10-15): the tech-writer's last message and the notes its latest successful run wrote,
// each opening in Obsidian.
function DocsResult({ detail }: { detail: ItemDetail }) {
  const { item } = detail;
  const run = detail.runs.find((candidate) => candidate.outcome === "success");
  const notes = run ? writtenNotes(run.outputs, item.vault) : [];

  if (item.kind !== "docs" || (!item.resolution && notes.length === 0)) {
    return null;
  }

  return (
    <section className="card result-section">
      <h2>Result · {item.status}{run ? ` · RUN-${run.id}` : ""}</h2>
      {item.resolution && <MarkdownBlock text={item.resolution} />}
      {notes.length > 0 && <ul className="item-list">{notes.map((path) => <li key={path}><DocLink vault={item.vault} path={path} /></li>)}</ul>}
    </section>
  );
}

// Open questions and known issues the tech-writer raised while merging this task's draft.
function Findings({ detail }: { detail: ItemDetail }) {
  if (detail.findings.length === 0) {
    return null;
  }

  return (
    <>
      <h2>Findings</h2>
      <ul className="item-list">
        {detail.findings.map((finding) => (
          <li key={finding.id}><Link href={itemPath(finding)}>{finding.id}</Link> · {finding.status} · {finding.title}</li>
        ))}
      </ul>
    </>
  );
}

// Open human items get their forms; closed ones show what was answered and uploaded.
function Resolution({ detail }: { detail: ItemDetail }) {
  const { item } = detail;

  if (item.assignee !== "human") {
    return null;
  }

  if (item.kind === "finding" && item.status === "in-progress") {
    return <p className="muted">Being added to the register; reload in a moment.</p>;
  }

  return isOpen(item) ? <OpenForms detail={detail} /> : <ClosedOutcome detail={detail} />;
}

function OpenForms({ detail }: { detail: ItemDetail }) {
  const { item } = detail;

  const steps = isHumanTaskData(item.data) ? item.data.steps : [];

  if (item.kind !== "finding") {
    return (
      <>
        <h2 id="answer">{item.kind === "question" ? "Your answer" : "Close the task"}</h2>
        <CloseItemForm adoId={item.pbiId} itemId={item.id} kind={item.kind} accept={ACCEPT} steps={steps} stepViews={steps.map((step, index) => <StepView key={index} step={step} />)} />
      </>
    );
  }

  return (
    <>
      <h2 id="answer">Submit to vault</h2>
      <FindingForm adoId={item.pbiId} itemId={item.id} title={item.title} text={item.body ?? ""} data={item.data as FindingData} />
      <h2>Or close it here</h2>
      <CloseItemForm adoId={item.pbiId} itemId={item.id} kind={item.kind} accept={ACCEPT} />
    </>
  );
}

function ClosedOutcome({ detail }: { detail: ItemDetail }) {
  const { item, attachments } = detail;

  return (
    <>
      <h2>{item.kind === "human" ? "Outcome" : "Answer"}</h2>
      <p>{item.status}</p>
      {item.resolution && <ResolutionText text={item.resolution} />}
      <AttachmentList item={item} attachments={attachments} />
    </>
  );
}

// Per-step answers are markdown (headings, JSON in code blocks); older answers are plain text, kept with their line breaks.
function ResolutionText({ text }: { text: string }) {
  return /^### /m.test(text) ? <MarkdownBlock text={text} /> : <div className="text-block">{text}</div>;
}
