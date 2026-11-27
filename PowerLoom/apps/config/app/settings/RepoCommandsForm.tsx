"use client";

import type { RepoCheck } from "@powerloom/core";
import type { BuildCommands } from "@powerloom/db";
import { useActionState } from "react";
import { KeptForm, ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveRepoCommandsServerAction } from "./actions";

// A repo's build and test commands for the vault's coding runs (the implementation agent's GSD runs them in the sandbox).
// Folded under the row until wanted; the summary shows what is saved. Each is one command or `cd <folder> && <command>`.
export function RepoCommandsForm({ repo, commands, checks, checksText }: { repo: string; commands: BuildCommands; checks: RepoCheck[]; checksText: string }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveRepoCommandsServerAction, null);

  return (
    <details className="resource-commands">
      <summary title="Build, test and review check commands">{summaryOf(commands, checks)}</summary>
      <KeptForm action={action}>
        <input type="hidden" name="repo" value={repo} />
        <div className="field-grid">
          <label className="field"><span>Build</span><input name="build" defaultValue={commands.build ?? ""} placeholder="dotnet build MySolution.sln" aria-label={`${repo} build command`} /></label>
          <label className="field"><span>Test</span><input name="test" defaultValue={commands.test ?? ""} placeholder="dotnet test MySolution.sln --no-build" aria-label={`${repo} test command`} /></label>
          <label className="field"><span>Review checks</span><textarea name="checks" rows={3} defaultValue={checksText} placeholder={"warnings: dotnet build --no-restore\nformat: dotnet format --verify-no-changes --include {files}"} aria-label={`${repo} review check commands`} /></label>
        </div>
        <div className="actions">
          <button type="submit" className="secondary small" disabled={isSaving}>{isSaving ? "Saving…" : "Save commands"}</button>
          <ResultLine result={result} />
        </div>
      </KeptForm>
    </details>
  );
}

function summaryOf(commands: BuildCommands, checks: RepoCheck[]): string {
  const parts = [commands.build && `build: ${commands.build}`, commands.test && `test: ${commands.test}`, checks.length > 0 && `checks: ${checks.map((check) => check.name).join(", ")}`].filter(Boolean);

  return parts.length > 0 ? parts.join(" · ") : "No build, test or check commands: runs use the usual dotnet and npm ones";
}
