"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { deleteFlowScheduleAction, runFlowScheduleNowAction, saveFlowScheduleAction, type FlowScheduleDraft } from "@/app/actions";
import { formatTime } from "@/lib/format";
import { startedExecutionOf, type FlowScheduleView } from "@/lib/flowScheduleView";

interface ScheduleForm {
  id: number | null;
  name: string;
  cron: string;
  enabled: boolean;
  description: string;
  acceptanceCriteria: string;
  pbi: string | null;
  repos: string[];
}

const NEW_SCHEDULE: ScheduleForm = { id: null, name: "", cron: "", enabled: true, description: "", acceptanceCriteria: "", pbi: null, repos: [] };

// The trigger node's panel: the schedules that run the flow. On its cron a schedule starts an execution of the saved
// flow for a new task made from its text, none while its last execution still runs; "Create now" starts one at once,
// also for a schedule that is off. The schedules are PowerLoom's task schedules (the Tasks page lists them too).
export function FlowSchedulesPanel({ flowId, onClose }: { flowId: string | null; onClose: () => void }) {
  const [schedules, setSchedules] = useState<FlowScheduleView[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<ScheduleForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (flowId === null) return;

    try {
      const response = await fetch(`/api/schedules?flowId=${encodeURIComponent(flowId)}`, { cache: "no-store" });

      if (!response.ok) throw new Error(`The schedules could not be read (${response.status}).`);
      setSchedules((await response.json()) as FlowScheduleView[]);
      setLoadError(null);
    } catch (cause: unknown) {
      setLoadError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [flowId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const change = async (action: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(true);
    setError(null);
    setNotice(null);

    const outcome = await action();

    setBusy(false);
    if (!outcome.ok) {
      setError(outcome.error);

      return false;
    }
    await reload();

    return true;
  };

  const save = async (values: ScheduleForm) => {
    if (flowId === null) return;
    if (await change(() => saveFlowScheduleAction(draftOf(flowId, values)))) setForm(null);
  };

  const remove = async (schedule: FlowScheduleView) => {
    if (!window.confirm(`Delete the schedule "${schedule.name}"? Its executions and tasks stay.`)) return;
    await change(() => deleteFlowScheduleAction(schedule.id));
  };

  const runNow = async (schedule: FlowScheduleView) => {
    await change(async () => {
      const outcome = await runFlowScheduleNowAction(schedule.id);

      if (outcome.ok) setNotice(outcome.value.result);

      return outcome;
    });
  };

  const execution = notice === null ? null : startedExecutionOf(notice);

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal card" role="dialog" aria-modal="true" aria-labelledby="schedules-title" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h2 id="schedules-title">Schedules</h2>
          <button type="button" className="secondary small" onClick={onClose}>Close</button>
        </div>
        <p className="muted">On its cron a schedule runs the saved flow for a new task made from its text. None starts while the schedule's last execution still runs. A schedule that is off only runs with Create now.</p>
        {flowId === null ? <p className="muted">Save the flow first: a schedule runs a saved flow.</p> : (
          <>
            {loadError && <div className="problems">{loadError}</div>}
            {!schedules && !loadError && <p className="muted">Loading…</p>}
            {schedules && schedules.length === 0 && form === null && <p className="muted">No schedule runs this flow yet.</p>}
            {schedules && (
              <ul className="schedule-list">
                {schedules.map((schedule) => (
                  <ScheduleRow key={schedule.id} schedule={schedule} busy={busy} onToggle={() => save({ ...schedule, enabled: !schedule.enabled })} onEdit={() => setForm(schedule)} onRunNow={() => runNow(schedule)} onDelete={() => remove(schedule)} />
                ))}
              </ul>
            )}
            {form && <ScheduleFields form={form} busy={busy} onChange={setForm} onSave={() => save(form)} onCancel={() => setForm(null)} />}
          </>
        )}
        {error && <div className="problems">{error}</div>}
        {notice && <div className="notice">{execution ? <>Started <Link href={`/executions/${encodeURIComponent(execution)}`}>{execution}</Link>.</> : notice}</div>}
        <div className="modal-foot">
          <span className="muted">{flowId === null ? "" : "Each tick uses the flow's latest saved version."}</span>
          <button type="button" onClick={() => setForm(NEW_SCHEDULE)} disabled={flowId === null || busy || form !== null}>New schedule</button>
        </div>
      </div>
    </div>
  );
}

function ScheduleRow({ schedule, busy, onToggle, onEdit, onRunNow, onDelete }: { schedule: FlowScheduleView; busy: boolean; onToggle: () => void; onEdit: () => void; onRunNow: () => void; onDelete: () => void }) {
  return (
    <li className="schedule">
      <label className="inline" title={schedule.enabled ? "On: ticks on its cron" : "Off: runs only with Create now"}>
        <input type="checkbox" checked={schedule.enabled} disabled={busy} onChange={onToggle} aria-label={`${schedule.name} is on`} />
      </label>
      <span className="schedule-text">
        <span className="schedule-name">{schedule.name}</span>
        <span className="faint"><code>{schedule.cron}</code> · {schedule.lastRunAt ? `last tick ${formatTime(schedule.lastRunAt)}: ${schedule.lastResult ?? ""}` : "no tick yet"}</span>
      </span>
      <span className="schedule-actions">
        <button type="button" className="secondary small" onClick={onRunNow} disabled={busy}>Create now</button>
        <button type="button" className="secondary small" onClick={onEdit} disabled={busy}>Edit</button>
        <button type="button" className="danger small" onClick={onDelete} disabled={busy}>Delete</button>
      </span>
    </li>
  );
}

function ScheduleFields({ form, busy, onChange, onSave, onCancel }: { form: ScheduleForm; busy: boolean; onChange: (form: ScheduleForm) => void; onSave: () => void; onCancel: () => void }) {
  return (
    <div className="new-task">
      <label>
        Task title
        <input value={form.name} maxLength={120} onChange={(event) => onChange({ ...form, name: event.target.value })} placeholder="Also the schedule's name" autoFocus />
      </label>
      <label>
        Cron
        <input value={form.cron} onChange={(event) => onChange({ ...form, cron: event.target.value })} placeholder="0 7 * * 1 (minute hour day month weekday)" />
      </label>
      <label>
        Description
        <textarea value={form.description} rows={3} onChange={(event) => onChange({ ...form, description: event.target.value })} placeholder="What to do" />
      </label>
      <label>
        Acceptance criteria
        <textarea value={form.acceptanceCriteria} rows={2} onChange={(event) => onChange({ ...form, acceptanceCriteria: event.target.value })} placeholder="When it is done" />
      </label>
      <label className="inline">
        <input type="checkbox" checked={form.enabled} onChange={(event) => onChange({ ...form, enabled: event.target.checked })} /> On
      </label>
      <div className="schedule-actions">
        <button type="button" onClick={onSave} disabled={busy || !isComplete(form)}>{busy ? "Saving…" : "Save schedule"}</button>
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}

function isComplete(form: ScheduleForm): boolean {
  return [form.name, form.cron, form.description, form.acceptanceCriteria].every((field) => field.trim() !== "");
}

function draftOf(flowId: string, form: ScheduleForm): FlowScheduleDraft {
  return { id: form.id, flowId, name: form.name, cron: form.cron, enabled: form.enabled, description: form.description, acceptanceCriteria: form.acceptanceCriteria, pbi: form.pbi, repos: form.repos };
}
