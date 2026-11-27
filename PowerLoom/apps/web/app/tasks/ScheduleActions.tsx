"use client";

import type { FormEvent } from "react";
import { useFormStatus } from "react-dom";
import { confirmedSubmit } from "@/lib/confirmSubmit";
import { createNowAction, deleteScheduleServerAction } from "./schedules/actions";

// "Run now" runs the schedule at once: it creates one task of the list below (what happened shows in Last tick); "Delete" asks first.
export function ScheduleActions({ id, name }: { id: number; name: string }) {
  return (
    <div className="actions">
      <form action={createNowAction}>
        <input type="hidden" name="id" value={id} />
        <CreateNowButton />
      </form>
      <form action={deleteScheduleServerAction} onSubmit={(event) => confirmDelete(event, name)}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="danger small">Delete</button>
      </form>
    </div>
  );
}

function CreateNowButton() {
  const { pending } = useFormStatus();

  return <button type="submit" className="secondary small" disabled={pending} title="Create this schedule's task now, without waiting for the next tick (not while its last task still waits)">{pending ? "Running…" : "Run now"}</button>;
}

function confirmDelete(event: FormEvent<HTMLFormElement>, name: string): void {
  confirmedSubmit(event, { title: `Delete the scheduled task "${name}"?`, message: "Tasks it already created stay.", confirmLabel: "Delete", isDanger: true });
}
