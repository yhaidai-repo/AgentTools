import type { AgentResult } from "@powerloom/core/src/models/AgentResult";
import type { FindingData } from "@powerloom/core/src/models/FindingData";
import { attachmentRef } from "@powerloom/core/src/attachmentIds";
import { showsHandoff } from "@powerloom/core/src/tasks/showsHandoff";
import { isEditableTask, takesPriority } from "@powerloom/core/src/rerunTask";
import { isHumanTaskData } from "@powerloom/core/src/humanTasks";
import { formOf } from "@powerloom/core/src/answerForms/formOf";
import { hasOwnForm } from "../lib/hasOwnForm";
import { recommendedOf } from "../lib/recommendedOf";
import { isOpen, takesFiles } from "@powerloom/core/src/tasks/items";
import Link from "next/link";
import { MarkdownBlock } from "../components/MarkdownBlock";
import { writtenNotes } from "../lib/writtenNotes";
import type { ItemActions } from "../models/ItemActions";
import type { ItemPageData } from "../models/ItemPageData";
import type { ItemParts } from "../models/ItemParts";
import type { TaskHrefs } from "../models/TaskHrefs";
import { AttachTaskFilesForm } from "./AttachTaskFilesForm";
import { CloseItemForm } from "./CloseItemForm";
import { EditTaskForm } from "./EditTaskForm";
import { FindingForm } from "./FindingForm";
import { HandoffSection } from "./HandoffSection";
import { StepView } from "./HumanTaskContent";
import { ItemContent } from "./ItemContent";
import { ItemHeader } from "./ItemHeader";
import { PlannedDatesSection } from "./PlannedDatesSection";
import { TaskEstimateSection } from "./TaskEstimateSection";
import { TaskNotesForm } from "./TaskNotesForm";
import { TaskPriorityForm } from "./TaskPriorityForm";
import { TaskResultSets } from "./TaskResultSets";
import { HrefLink } from "../components/HrefLink";

interface ItemViewProps {
  page: ItemPageData;
  /** The page's `v` parameter: the result version chosen. */
  chosen: string | undefined;
  hrefs: TaskHrefs;
  /** The app's server actions behind the forms. */
  actions: ItemActions;
  /** The app's own buttons and pieces. */
  parts: ItemParts;
  /** One result version's content, loaded only when it is shown. */
  loadResult: (kind: AgentResult["kind"], id: string) => Promise<AgentResult | null>;
}

type Item = ItemPageData["detail"]["item"];

// One item's page, under its PBI or (for items without one) under Tasks; `chosen` is the result version in its URL.
export function ItemView({ page, chosen, hrefs, actions, parts, loadResult }: ItemViewProps) {
  const { detail } = page;
  const { item } = detail;

  return (
    <>
      <ItemHeader page={page} hrefs={hrefs} parts={parts} />
      {item.status === "deleted" && <p className="result-error">Deleted: hidden everywhere; agents won&apos;t create it again.</p>}
      <EditTask item={item} hrefs={hrefs} action={actions.edit} />
      <TaskPriority item={item} hrefs={hrefs} action={actions.setPriority} />
      {showsHandoff(item) && <HandoffSection text={page.handoff} hrefs={hrefs} />}
      <ItemContent item={item} hrefs={hrefs} editable={isEditableTask(item)} />
      <TaskNotes item={item} hrefs={hrefs} action={actions.saveNotes} />
      <TaskFiles detail={detail} hrefs={hrefs} parts={parts} action={actions.attach} />
      <AgentResult item={item} />
      <TaskEstimateSection estimate={detail.estimate} />
      <PlannedDatesSection plan={page.planned} />
      <DocsResult detail={detail} hrefs={hrefs} />
      <TaskResultSets page={page} chosen={chosen} hrefs={hrefs} loadResult={loadResult} />
      {parts.recordings}
      <Findings detail={detail} hrefs={hrefs} />
      <Resolution detail={detail} hrefs={hrefs} parts={parts} actions={actions} />
    </>
  );
}

// An agent task's text as fields, while it isn't running (user decision 2026-10-26). ItemContent leaves those sections
// out then.
function EditTask({ item, hrefs, action }: { item: Item; hrefs: TaskHrefs; action: ItemActions["edit"] }) {
  if (!isEditableTask(item)) {
    return null;
  }

  return <EditTaskForm action={action} adoId={item.pbiId} itemId={item.id} path={hrefs.task(item)} text={{ title: item.title, description: item.body ?? "" }} />;
}

function TaskPriority({ item, hrefs, action }: { item: Item; hrefs: TaskHrefs; action: ItemActions["setPriority"] }) {
  if (!takesPriority(item)) {
    return null;
  }

  return <TaskPriorityForm action={action} adoId={item.pbiId} itemId={item.id} path={hrefs.task(item)} priority={item.priority} />;
}

// A test task's own notes (user decision 2026-10-21): editable at any time, read by the agent on every run.
function TaskNotes({ item, hrefs, action }: { item: Item; hrefs: TaskHrefs; action: ItemActions["saveNotes"] }) {
  if (item.kind !== "test") {
    return null;
  }

  return (
    <>
      <h2>My notes</h2>
      <p className="hint">The test agent reads these on every run: test data, the environment, cases to check first.</p>
      <TaskNotesForm action={action} itemId={item.id} path={hrefs.task(item)} text={((item.data ?? {}) as { userNotes?: string }).userNotes ?? ""} />
    </>
  );
}

// An agent task's files (user decision 2026-11-06): added while it is still to do, read by its agent on its next run.
function TaskFiles({ detail, hrefs, parts, action }: { detail: ItemPageData["detail"]; hrefs: TaskHrefs; parts: ItemParts; action: ItemActions["attach"] }) {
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
      <AttachmentList item={item} attachments={attachments} hrefs={hrefs} />
      {takesFiles(item) && <AttachTaskFilesForm action={action} adoId={item.pbiId} itemId={item.id} accept={parts.accept} />}
    </>
  );
}

function AttachmentList({ item, attachments, hrefs }: { item: Item; attachments: ItemPageData["detail"]["attachments"]; hrefs: TaskHrefs }) {
  if (attachments.length === 0) {
    return null;
  }

  return (
    <ul>
      {attachments.map((entry) => <li key={entry.id}><HrefLink plain href={hrefs.attachment(item, entry.id)}>{attachmentRef(entry.id)} {entry.fileName}</HrefLink></li>)}
    </ul>
  );
}

// An agent task that ran without a PBI (a task created on the Tasks page) keeps its result as its resolution, in
// Markdown (Better Research's no-PBI path); a PBI task's results are separate items, shown by Results.
function AgentResult({ item }: { item: Item }) {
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
function DocsResult({ detail, hrefs }: { detail: ItemPageData["detail"]; hrefs: TaskHrefs }) {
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
      {notes.length > 0 && <ul className="item-list">{notes.map((path) => <li key={path}><DocLink vault={item.vault} path={path} hrefs={hrefs} /></li>)}</ul>}
    </section>
  );
}

// Opens the vault's note in Obsidian; the plain path when the app does not know where the vault is.
function DocLink({ vault, path, hrefs }: { vault: string; path: string; hrefs: TaskHrefs }) {
  const href = hrefs.doc(vault, path);

  return href ? <a href={href}>{path}</a> : <span>{path}</span>;
}

// Open questions and known issues the tech-writer raised while merging this task's draft.
function Findings({ detail, hrefs }: { detail: ItemPageData["detail"]; hrefs: TaskHrefs }) {
  if (detail.findings.length === 0) {
    return null;
  }

  return (
    <>
      <h2>Findings</h2>
      <ul className="item-list">
        {detail.findings.map((finding) => (
          <li key={finding.id}><Link href={hrefs.task(finding)}>{finding.id}</Link> · {finding.status} · {finding.title}</li>
        ))}
      </ul>
    </>
  );
}

interface ResolutionProps {
  detail: ItemPageData["detail"];
  hrefs: TaskHrefs;
  parts: ItemParts;
  actions: ItemActions;
}

// Open human items get their forms; closed ones show what was answered and uploaded.
function Resolution({ detail, hrefs, parts, actions }: ResolutionProps) {
  const { item } = detail;

  if (item.assignee !== "human") {
    return null;
  }

  if (item.kind === "finding" && item.status === "in-progress") {
    return <p className="muted">Being added to the register; reload in a moment.</p>;
  }

  return isOpen(item) ? <OpenForms item={item} hrefs={hrefs} parts={parts} actions={actions} /> : <ClosedOutcome detail={detail} hrefs={hrefs} />;
}

function OpenForms({ item, hrefs, parts, actions }: { item: Item; hrefs: TaskHrefs; parts: ItemParts; actions: ItemActions }) {
  const form = hasOwnForm(item.data) ? formOf(item.data) : null;
  const steps = isHumanTaskData(item.data) ? item.data.steps : [];

  if (item.kind !== "finding") {
    return (
      <>
        <h2 id="answer">{item.kind === "question" ? "Your answer" : "Close the task"}</h2>
        <CloseItemForm action={actions.close} adoId={item.pbiId} itemId={item.id} kind={item.kind} accept={parts.accept} steps={steps} stepViews={steps.map((step, index) => <StepView key={index} step={step} hrefs={hrefs} />)} form={form} recommended={recommendedOf(item.data)} />
      </>
    );
  }

  return (
    <>
      <h2 id="answer">Submit to vault</h2>
      <FindingForm action={actions.submitFinding} adoId={item.pbiId} itemId={item.id} title={item.title} text={item.body ?? ""} data={item.data as FindingData} />
      <h2>Or close it here</h2>
      <CloseItemForm action={actions.close} adoId={item.pbiId} itemId={item.id} kind={item.kind} accept={parts.accept} form={form} />
    </>
  );
}

function ClosedOutcome({ detail, hrefs }: { detail: ItemPageData["detail"]; hrefs: TaskHrefs }) {
  const { item, attachments } = detail;

  return (
    <>
      <h2>{item.kind === "human" ? "Outcome" : "Answer"}</h2>
      <p>{item.status}</p>
      {item.resolution && <ResolutionText text={item.resolution} />}
      <AttachmentList item={item} attachments={attachments} hrefs={hrefs} />
    </>
  );
}

// Per-step answers are markdown (headings, JSON in code blocks); older answers are plain text, kept with their line breaks.
function ResolutionText({ text }: { text: string }) {
  return /^### /m.test(text) ? <MarkdownBlock text={text} /> : <div className="text-block">{text}</div>;
}
