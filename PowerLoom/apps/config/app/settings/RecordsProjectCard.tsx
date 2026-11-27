"use client";

import { useActionState } from "react";
import { KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveRecordsProjectAction } from "./recordsProjectActions";

// The project that approved problem-report records go into, for the whole PowerLoom. `project` is null while PowerLoom isn't
// reachable: then no form, so an empty box can't overwrite the saved project.
export function RecordsProjectCard({ project }: { project: string | null }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveRecordsProjectAction, null);

  if (project === null) {
    return (
      <section className="panel settings-card">
        <SettingsHead title="Problem-report records" />
        <div className="settings-body"><p className="text-warn">Records project: unknown, PowerLoom isn&apos;t reachable.</p></div>
      </section>
    );
  }

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title="Problem-report records" description="For the whole PowerLoom, not only this vault." />
      <div className="settings-body">
        <label className="field">
          <span>Project that approved problem-report records go into</span>
          {/* A typed-in input ignores a new default: the key remounts it to show the value as the server saved it. */}
          <input key={project} type="text" name="project" defaultValue={project} spellCheck={false} />
        </label>
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
