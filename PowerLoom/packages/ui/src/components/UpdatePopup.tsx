"use client";

import type { UpdateRequestAnswer, UpdateStatus } from "@powerloom/core";
import type { ReactNode } from "react";
import type { UpdateNotice } from "../models/UpdateNotice";
import { TimeAgo } from "./TimeAgo";
import { type UpdateWatch, useUpdateWatch } from "./useUpdateWatch";

const SHOWN_CHANGES = 5;

// The self-update's popup in the bottom-right corner of every page of every app (user request 2026-11-27): it offers an
// update the release branch has, and once Update is clicked it follows the host's updater through the restart. Each app
// gives its own server action and serves /api/update.
export function UpdatePopup({ requestUpdate }: { requestUpdate: () => Promise<UpdateRequestAnswer> }) {
  const watch = useUpdateWatch(requestUpdate);

  if (watch.notice.kind === "hidden") {
    return null;
  }

  return (
    <aside className="update-popup" role="status" aria-live="polite">
      <NoticeBody notice={watch.notice} watch={watch} />
      {watch.error ? <p className="update-error">{watch.error}</p> : null}
    </aside>
  );
}

function NoticeBody({ notice, watch }: { notice: UpdateNotice; watch: UpdateWatch }) {
  switch (notice.kind) {
    case "available":
      return (
        <Notice title="Update available" actions={<UpdateActions watch={watch} label="Update" />}>
          <p>{plural(notice.commitsBehind, "new change")} on the release branch.</p>
          <ChangeList changes={notice.changes} total={notice.commitsBehind} />
        </Notice>
      );
    case "requested":
      return (
        <Notice title="Update requested" isBusy>
          <p>It starts at the updater&apos;s next check (last check <TimeAgo date={notice.checkedAt} />).</p>
          {notice.checkProblem ? <p>The last check failed: {notice.checkProblem}</p> : null}
        </Notice>
      );
    case "updating":
      return (
        <Notice title="Updating PowerLoom" isBusy>
          <p>{updatingText(notice.runsInProgress)}</p>
        </Notice>
      );
    case "restarting":
      return (
        <Notice title="PowerLoom is restarting" isBusy>
          <p>This page reconnects when it is back.</p>
        </Notice>
      );
    case "unreachable":
      return (
        <Notice title="PowerLoom isn't answering">
          <p>It has been away for over 10 minutes during the update. On the PC that runs it, the update&apos;s log is in PowerLoom&apos;s logs folder.</p>
        </Notice>
      );
    case "check-failing":
      return (
        <Notice title="Update checks are failing" actions={<LaterAction watch={watch} />}>
          <p>{notice.problem}</p>
          <p>Failing since <TimeAgo date={notice.since} />.</p>
        </Notice>
      );
    case "updated":
      return (
        <Notice title="PowerLoom updated" actions={<ReloadActions watch={watch} />}>
          <p>{notice.message ?? "The new version runs."} Reload to use it.</p>
        </Notice>
      );
    case "failed":
      return (
        <Notice title="Update failed" actions={<UpdateActions watch={watch} label="Try again" />}>
          <p>{notice.message ?? "The updater reported no reason."}</p>
        </Notice>
      );
    default:
      return null;
  }
}

function Notice({ title, isBusy = false, actions, children }: { title: string; isBusy?: boolean; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <h2 className="update-title">
        {isBusy ? <span className="update-spinner" aria-hidden="true" /> : null}
        {title}
      </h2>
      {children}
      {actions ? <div className="update-actions">{actions}</div> : null}
    </>
  );
}

function ChangeList({ changes, total }: { changes: UpdateStatus["changes"]; total: number }) {
  if (changes.length === 0) {
    return null;
  }

  const hidden = total - Math.min(changes.length, SHOWN_CHANGES);

  return (
    <details className="update-changes">
      <summary>What&apos;s new</summary>
      <ul>
        {changes.slice(0, SHOWN_CHANGES).map((change) => <li key={change.commit}>{change.subject}</li>)}
      </ul>
      {hidden > 0 ? <p>and {plural(hidden, "more change")}</p> : null}
    </details>
  );
}

function UpdateActions({ watch, label }: { watch: UpdateWatch; label: string }) {
  return (
    <>
      <button type="button" className="secondary" onClick={watch.later}>Later</button>
      <button type="button" onClick={() => void watch.request()} data-busy={watch.isRequesting ? "" : undefined}>{label}</button>
    </>
  );
}

function LaterAction({ watch }: { watch: UpdateWatch }) {
  return <button type="button" className="secondary" onClick={watch.later}>Later</button>;
}

function ReloadActions({ watch }: { watch: UpdateWatch }) {
  return (
    <>
      <button type="button" className="secondary" onClick={watch.close}>Close</button>
      <button type="button" onClick={() => window.location.reload()}>Reload</button>
    </>
  );
}

// The deploy holds new runs back and lets the ones in progress finish before it restarts anything.
function updatingText(runsInProgress: number): string {
  if (runsInProgress === 0) {
    return "Building and restarting. This takes a few minutes.";
  }

  return `Waiting for ${plural(runsInProgress, "agent run")} to finish; no new run starts meanwhile.`;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
