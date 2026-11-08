"use client";

import type { FlowTarget } from "@powerloom/core/src/models/FlowTarget";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { runFlowAction } from "@/app/actions";
import type { RunOptions } from "@/lib/runOptions";
import { chosenTarget, type RunTab } from "@/lib/runTarget";
import type { PbiTarget, TaskTarget } from "@/lib/targets";
import type { NewTaskForm } from "@/models/NewTaskForm";

const EMPTY_NEW_TASK: NewTaskForm = { title: "", description: "", acceptanceCriteria: "", repos: [] };

// Run a flow: pick what it runs for, a PBI (only with active Azure DevOps), an open agent task of the vault (lists from
// /api/targets) or a new task, then flow.run; the browser goes to the new execution's page.
export function RunDialog({ flowId, flowName, onClose }: { flowId: string; flowName: string; onClose: () => void }) {
  const router = useRouter();
  const [targets, setTargets] = useState<RunOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pickedTab, setPickedTab] = useState<RunTab | null>(null);
  const [search, setSearch] = useState("");
  const [pbiId, setPbiId] = useState<number | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  const [newTask, setNewTask] = useState<NewTaskForm>(EMPTY_NEW_TASK);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
  const target = chosenTarget(tab, pbiId, itemId, newTask, needsRepo);

  const run = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);

    const outcome = await runFlowAction(flowId, target);

    if (outcome.ok) {
      router.push(`/executions/${encodeURIComponent(outcome.value.executionId)}`);
    } else {
      setError(outcome.error);
      setBusy(false);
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
        {tab === "new-task" ? <NewTaskFields form={newTask} onChange={setNewTask} repos={targets?.repos ?? []} needsRepo={needsRepo} /> : (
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
        <div className="modal-foot">
          <span className="muted">{target ? `Runs for ${targetLabel(target)}` : (tab === "new-task" ? (needsRepo ? "Fill in all three fields and pick a repository" : "Fill in all three fields") : "Pick a target")}</span>
          <button type="button" onClick={run} disabled={busy || target === null}>{busy ? "Starting…" : "Run"}</button>
        </div>
      </div>
    </div>
  );
}

function NewTaskFields({ form, onChange, repos, needsRepo }: { form: NewTaskForm; onChange: (form: NewTaskForm) => void; repos: string[]; needsRepo: boolean }) {
  const toggle = (name: string) => onChange({ ...form, repos: form.repos.includes(name) ? form.repos.filter((chosen) => chosen !== name) : [...form.repos, name] });

  return (
    <div className="new-task">
      <label>
        Title
        <input value={form.title} maxLength={120} onChange={(event) => onChange({ ...form, title: event.target.value })} placeholder="What the agent should do, in one line" autoFocus />
      </label>
      <label>
        Description
        <textarea value={form.description} rows={4} onChange={(event) => onChange({ ...form, description: event.target.value })} placeholder="What to do" />
      </label>
      <label>
        Acceptance criteria
        <textarea value={form.acceptanceCriteria} rows={3} onChange={(event) => onChange({ ...form, acceptanceCriteria: event.target.value })} placeholder="When it is done" />
      </label>
      {needsRepo && (
        <fieldset className="repo-picker">
          <legend>Repository <small>the agents plan and build in the first one you pick</small></legend>
          {repos.length === 0 && <p className="muted">No repository is enabled: turn one on under Settings → Repositories.</p>}
          <div className="repo-chips">
            {repos.map((name) => (
              <label key={name} className={`repo-check${form.repos.includes(name) ? " chosen" : ""}`}>
                <input type="checkbox" checked={form.repos.includes(name)} onChange={() => toggle(name)} />
                <span>{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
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
