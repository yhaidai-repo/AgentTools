"use client";

import { ACCEPTED_EXTENSIONS } from "@powerloom/attachments/src/limits";
import { APPROVAL_MODES, type ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import type { FlowTarget } from "@powerloom/core/src/models/FlowTarget";
import { TaskContentFields } from "@powerloom/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { runFlowAction } from "@/app/actions";
import type { RunOptions } from "@/lib/runOptions";
import { chosenTarget, newTaskProblems, newTaskTarget, type RunTab } from "@/lib/runTarget";
import type { PbiTarget, TaskTarget } from "@/lib/targets";

const ACCEPT = ACCEPTED_EXTENSIONS.join(",");

const APPROVAL_LABELS: Record<ApprovalMode, string> = { ask: "Ask", auto: "Auto" };

const APPROVAL_HINTS: Record<ApprovalMode, string> = {
  ask: "Ask for approval: a person approves the plan before the next step starts",
  auto: "Auto: the next step starts without a review",
};

// Run a flow: pick what it runs for, a PBI (only with active Azure DevOps), an open agent task of the vault (lists from
// /api/targets) or a new task, and the run's approval mode (ask by default, for every step whatever the target), then
// flow.run; the browser goes to the new execution's page.
export function RunDialog({ flowId, flowName, onClose }: { flowId: string; flowName: string; onClose: () => void }) {
  const router = useRouter();
  const [targets, setTargets] = useState<RunOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pickedTab, setPickedTab] = useState<RunTab | null>(null);
  const [search, setSearch] = useState("");
  const [pbiId, setPbiId] = useState<number | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  const [approval, setApproval] = useState<ApprovalMode>("ask");
  const newTaskForm = useRef<HTMLFormElement>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [withoutFiles, setWithoutFiles] = useState<{ executionId: string; error: string } | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/targets?flowId=${encodeURIComponent(flowId)}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`The targets could not be read (${response.status}).`);
        const loaded = (await response.json()) as RunOptions;

        if (!cancelled) setTargets(loaded);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(cause instanceof Error ? cause.message : String(cause));
      });

    return () => {
      cancelled = true;
    };
  }, [flowId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const needle = search.trim().toLowerCase();
  const pbis = useMemo(() => (targets?.pbis ?? []).filter((pbi) => matchesPbi(pbi, needle)).slice(0, 100), [targets, needle]);
  const tasks = useMemo(() => (targets?.tasks ?? []).filter((task) => matchesTask(task, needle)).slice(0, 100), [targets, needle]);
  const tab = pickedTab ?? (targets?.adoActive ? "pbi" : "task");
  const needsRepo = targets?.needsRepo ?? false;
  const target = chosenTarget(tab, pbiId, itemId);

  const start = async (started: FlowTarget, files: FormData) => {
    setBusy(true);
    setError(null);

    const outcome = await runFlowAction(flowId, started, approval, files);

    if (!outcome.ok) {
      setError(outcome.error);
      setBusy(false);
    } else if (outcome.value.filesError !== null) {
      setWithoutFiles({ executionId: outcome.value.executionId, error: outcome.value.filesError });
      setBusy(false);
    } else {
      router.push(executionHref(outcome.value.executionId));
    }
  };

  const submitNewTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const found = newTaskProblems(form, needsRepo);

    setProblems(found);

    if (Object.keys(found).length === 0) {
      void start(newTaskTarget(form), form);
    }
  };

  const run = () => {
    if (tab === "new-task") {
      newTaskForm.current?.requestSubmit();
    } else if (target) {
      void start(target, new FormData());
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="run-dialog card" role="dialog" aria-modal="true" aria-labelledby="run-dialog-title" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h2 id="run-dialog-title">Run “{flowName}”</h2>
          <button type="button" className="secondary small" onClick={onClose}>Close</button>
        </div>
        <p className="muted">What does the flow run for? A task goes to the flow's first agent; the other first nodes get their tasks at once, the rest follow as the flow advances.</p>
        {targets && targets.disabledAgents.length > 0 && <div className="problems warn">Disabled agents in this flow: {targets.disabledAgents.join(", ")}. Their steps wait until the agents are turned on.</div>}
        <div className="tabs" role="tablist">
          {targets?.adoActive && <button type="button" role="tab" aria-selected={tab === "pbi"} className={`tab${tab === "pbi" ? " active" : ""}`} onClick={() => setPickedTab("pbi")}>A PBI <span className="count">{targets.pbis.length}</span></button>}
          <button type="button" role="tab" aria-selected={tab === "task"} className={`tab${tab === "task" ? " active" : ""}`} onClick={() => setPickedTab("task")}>An open task {targets && <span className="count">{targets.tasks.length}</span>}</button>
          <button type="button" role="tab" aria-selected={tab === "new-task"} className={`tab${tab === "new-task" ? " active" : ""}`} onClick={() => setPickedTab("new-task")}>New task</button>
        </div>
        <form ref={newTaskForm} onSubmit={submitNewTask} noValidate hidden={tab !== "new-task"} className="new-pbi">
          <div className="new-pbi-columns">
            <TaskContentFields problems={problems} repos={needsRepo ? targets?.repos ?? [] : undefined} settingsHref={targets?.settingsHref} accept={ACCEPT} />
          </div>
        </form>
        {tab !== "new-task" && (
          <>
            <input className="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tab === "pbi" ? "Search by id, title or status" : "Search by id, title, kind or status"} aria-label="Search" autoFocus />
            <div className="target-list">
              {loadError && <div className="problems">{loadError}</div>}
              {!targets && !loadError && <p className="muted">Loading…</p>}
              {targets && tab === "pbi" && (pbis.length === 0
                ? <p className="muted">No PBI matches.</p>
                : pbis.map((pbi) => (
                  <button type="button" key={pbi.pbiId} className={`target${pbiId === pbi.pbiId ? " chosen" : ""}`} onClick={() => setPbiId(pbi.pbiId)}>
                    <span className="id">PBI-{pbi.pbiId}</span>
                    <span className="title">{pbi.title}</span>
                    <span className="chip">{pbi.status}</span>
                  </button>
                )))}
              {targets && tab === "task" && (tasks.length === 0
                ? <p className="muted">No open agent task matches.</p>
                : tasks.map((task) => (
                  <button type="button" key={task.itemId} className={`target${itemId === task.itemId ? " chosen" : ""}`} onClick={() => setItemId(task.itemId)}>
                    <span className="id">{task.itemId}</span>
                    <span className="title">{task.title}<span className="faint"> · {task.kind}{task.pbiId === null ? "" : ` · PBI-${task.pbiId}`}</span></span>
                    <span className="chip">{task.status}</span>
                  </button>
                )))}
            </div>
          </>
        )}
        {error && <div className="problems">{error}</div>}
        {withoutFiles && <div className="problems">{withoutFiles.executionId} started, but its files weren't attached: {withoutFiles.error} Attach them on the task's page. <Link href={executionHref(withoutFiles.executionId)}>Open the execution</Link></div>}
        <div className="modal-foot">
          <span className="muted">{tab === "new-task" ? "Runs for a new task" : (target ? `Runs for ${targetLabel(target)}` : "Pick a target")}</span>
          <div className="run-actions">
            <ApprovalSelect value={approval} onChange={setApproval} disabled={busy} />
            <button type="button" onClick={run} disabled={busy || withoutFiles !== null || (tab !== "new-task" && target === null)}>{busy ? "Starting…" : "Run"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ApprovalSelect({ value, onChange, disabled }: { value: ApprovalMode; onChange: (mode: ApprovalMode) => void; disabled: boolean }) {
  return (
    <label className="approval-choice" title={APPROVAL_HINTS[value]}>
      Approval
      <select value={value} onChange={(event) => onChange(event.target.value as ApprovalMode)} disabled={disabled}>
        {APPROVAL_MODES.map((mode) => <option key={mode} value={mode} title={APPROVAL_HINTS[mode]}>{APPROVAL_LABELS[mode]}</option>)}
      </select>
    </label>
  );
}

function executionHref(executionId: string): string {
  return `/executions/${encodeURIComponent(executionId)}`;
}

function targetLabel(target: FlowTarget): string {
  switch (target.kind) {
    case "pbi":
      return `PBI-${target.pbiId}`;
    case "task":
      return target.itemId;
    case "new-task":
      return "a new task";
  }
}

function matchesPbi(pbi: PbiTarget, needle: string): boolean {
  return needle === "" || `pbi-${pbi.pbiId} ${pbi.title} ${pbi.status} ${pbi.type}`.toLowerCase().includes(needle);
}

function matchesTask(task: TaskTarget, needle: string): boolean {
  return needle === "" || `${task.itemId} ${task.title} ${task.kind} ${task.status} pbi-${task.pbiId ?? ""}`.toLowerCase().includes(needle);
}
