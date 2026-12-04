"use client";

import type { RepoCheck, RepoRow } from "@powerloom/core";
import type { BuildCommands } from "@powerloom/db";
import { ExternalLink } from "@powerloom/ui";
import { useTransition } from "react";
import { removeLocalRepoAction, setRepoEnabledAction } from "./actions";
import { RepoCommandsForm } from "./RepoCommandsForm";
import { TestCasesFolderForm } from "./TestCasesFolderForm";

// Where a repo comes from; `adoProject` holds a GitHub repo's owner.
const TAGS: Record<RepoRow["kind"], { className: string; text: (project: string) => string }> = {
  ado: { className: "source-tag ado", text: (project) => `ADO · ${project}` },
  github: { className: "source-tag ado", text: (owner) => `GitHub · ${owner}` },
  local: { className: "source-tag", text: () => "local" },
};

// One catalog repo: its switch saves at once; a local repo can be removed (an ADO or GitHub one comes back with the
// next sync). Its build, test and review check commands fold out under the row.
export function RepoRowForm({ repo, commands, checks, checksText }: { repo: RepoRow; commands: BuildCommands; checks: RepoCheck[]; checksText: string }) {
  const [isPending, startTransition] = useTransition();

  return (
    <div className={`resource-row${repo.excluded ? " off" : ""}`}>
      <label className="row-switch" title={repo.excluded ? "Off" : "On"}>
        <input type="checkbox" checked={!repo.excluded} disabled={isPending} onChange={(event) => startTransition(() => setRepoEnabledAction(repo.id, event.target.checked))} aria-label={`${repo.name} enabled`} />
        <span className="switch-knob" aria-hidden="true" />
      </label>
      <span className="resource-name-text">{repo.name}</span>
      <SourceTag repo={repo} />
      <span className="resource-target">{repo.defaultBranch?.replace(/^refs\/heads\//, "") ?? "–"}</span>
      <span className="resource-actions">{repo.kind === "local" && <button type="button" className="danger small" disabled={isPending} onClick={() => startTransition(() => removeLocalRepoAction(repo.id))}>Remove</button>}</span>
      <RepoCommandsForm repo={repo.name} commands={commands} checks={checks} checksText={checksText} />
      {repo.kind === "local" && <TestCasesFolderForm repo={repo} />}
    </div>
  );
}

// An ADO or GitHub repo's tag opens the repo in its own site; a local one has nowhere to go.
function SourceTag({ repo }: { repo: RepoRow }) {
  const tag = TAGS[repo.kind];
  const text = tag.text(repo.adoProject);

  if (repo.kind === "local") {
    return <span className={tag.className}>{text}</span>;
  }

  return <ExternalLink className={tag.className} href={browserUrl(repo.remoteUrl)} title="Open the repository">{text}</ExternalLink>;
}

// A clone URL can carry a user name (https://org@dev.azure.com/…) and GitHub's ends in .git; neither belongs in a link.
function browserUrl(remoteUrl: string): string {
  return remoteUrl.replace(/\/\/[^@/]+@/, "//").replace(/\.git$/, "");
}
