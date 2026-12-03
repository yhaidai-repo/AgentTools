"use client";

import type { UpdateRequestAnswer, UpdateStatus } from "@powerloom/core";
import type { ReactNode } from "react";
import { offeredUpdateTitle } from "../lib/releaseNotes";
import { noticeKey } from "../lib/updateNotice";
import type { UpdateNotice } from "../models/UpdateNotice";
import { NewChoicesPicker } from "./NewChoicesPicker";
import { ReleaseNotesBody } from "./ReleaseNotesBody";
import { ReplacedEditsList } from "./ReplacedEditsList";
import { TimeAgo } from "./TimeAgo";
import { type NoticeFold, useNoticeFold } from "./useNoticeFold";
import { type UpdateWatch, useUpdateWatch } from "./useUpdateWatch";

type ShownKind = Exclude<UpdateNotice["kind"], "hidden">;

const TITLES: Record<ShownKind, string> = {
  available: "Update available",
  requested: "Update requested",
  updating: "Updating PowerLoom",
  restarting: "PowerLoom is restarting",
  unreachable: "PowerLoom isn't answering",
  "check-failing": "Update checks are failing",
  updated: "PowerLoom updated",
  failed: "Update failed",
};

const BUSY_KINDS: ReadonlySet<ShownKind> = new Set(["requested", "updating", "restarting"]);

// The dot before a still notice's title, in the status colours the rest of PowerLoom uses.
const TONES: Record<ShownKind, string> = {
  available: "accent",
  requested: "accent",
  updating: "accent",
  restarting: "accent",
  unreachable: "error",
  "check-failing": "warn",
  updated: "ok",
  failed: "error",
};

interface UpdatePopupProps {
  /** Server action behind Update, given the names of the new choices ticked beside it (none when the release offers none). */
  requestUpdate: (install: string[]) => Promise<UpdateRequestAnswer>;
  /** Server action behind "Got it" on the edits a deploy replaced. */
  dismissReplacedEdits: () => Promise<UpdateStatus | null>;
  /** The Management app's address, for the links to where the old versions are kept; empty in Management itself. */
  managementUrl?: string;
}

// The self-update's popup in the top-right corner, under the menu, of every page of every app (user requests 2026-11-27,
// 2026-11-29): it offers an update the release branch has, and once Update is clicked it follows the host's updater through
// the restart. Each app gives its own server action and serves /api/update. Every notice can be minimised to a small pill
// that opens it again, or closed until a newer one (useNoticeFold).
export function UpdatePopup({ requestUpdate, dismissReplacedEdits, managementUrl = "" }: UpdatePopupProps) {
  const watch = useUpdateWatch(requestUpdate, dismissReplacedEdits);
  const fold = useNoticeFold(noticeKey(watch.notice));
  const { notice } = watch;

  if (notice.kind === "hidden" || fold.isClosed) {
    return null;
  }

  if (fold.isFolded) {
    return <FoldedNotice kind={notice.kind} onOpen={fold.unfold} />;
  }

  return (
    <aside className={`update-popup tone-${TONES[notice.kind]}`} role="status" aria-live="polite">
      <NoticeHead kind={notice.kind} title={noticeTitle(notice)} fold={fold} />
      <NoticeBody notice={notice} watch={watch} error={watch.error} managementUrl={managementUrl} />
    </aside>
  );
}

// An offered update is titled by its version, or without one by its newest notes' date and short commit; the pill keeps the short title.
function noticeTitle(notice: UpdateNotice & { kind: ShownKind }): string {
  const offered = notice.kind === "available" ? offeredUpdateTitle(notice.releaseNotes, notice.latestCommit, notice.latestVersion) : null;

  return offered ?? TITLES[notice.kind];
}

function FoldedNotice({ kind, onOpen }: { kind: ShownKind; onOpen: () => void }) {
  return (
    <button type="button" className={`update-popup folded tone-${TONES[kind]}`} onClick={onOpen} title="Show the update notice" aria-label={`${TITLES[kind]}: show`}>
      <NoticeTitleText kind={kind} />
    </button>
  );
}

function NoticeHead({ kind, title, fold }: { kind: ShownKind; title: string; fold: NoticeFold }) {
  return (
    <div className="update-head">
      <h2 className="update-title"><NoticeTitleText kind={kind} title={title} /></h2>
      <button type="button" className="update-window-button" onClick={fold.fold} title="Minimise" aria-label="Minimise the update notice">
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>
      <button type="button" className="update-window-button" onClick={fold.close} title="Close" aria-label="Close the update notice">
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>
    </div>
  );
}

function NoticeTitleText({ kind, title = TITLES[kind] }: { kind: ShownKind; title?: string }) {
  return (
    <>
      {BUSY_KINDS.has(kind) ? <span className="update-spinner" aria-hidden="true" /> : <span className="update-dot" aria-hidden="true" />}
      {title}
    </>
  );
}

// The text, then a foot with the request's error and the actions, as a PowerLoom card has its Save at its foot.
function NoticeBody({ notice, watch, error, managementUrl }: { notice: UpdateNotice; watch: UpdateWatch; error: string | null; managementUrl: string }) {
  return (
    <>
      <div className="update-body"><NoticeText notice={notice} watch={watch} managementUrl={managementUrl} /></div>
      <NoticeFoot notice={notice} watch={watch} error={error} />
    </>
  );
}

function NoticeFoot({ notice, watch, error }: { notice: UpdateNotice; watch: UpdateWatch; error: string | null }) {
  const actions = noticeActions(notice, watch);

  if (!actions && !error) {
    return null;
  }

  return (
    <div className="update-foot">
      {error ? <p className="update-error">{error}</p> : null}
      {actions}
    </div>
  );
}

function noticeActions(notice: UpdateNotice, watch: UpdateWatch): ReactNode {
  switch (notice.kind) {
    case "available":
      return <UpdateActions watch={watch} label="Update" />;
    case "failed":
      return <UpdateActions watch={watch} label="Try again" />;
    case "check-failing":
      return <LaterAction watch={watch} />;
    case "updated":
      return <ReloadActions watch={watch} hasReplacedEdits={notice.replacedEdits.length > 0} />;
    default:
      return null;
  }
}

function NoticeText({ notice, watch, managementUrl }: { notice: UpdateNotice; watch: UpdateWatch; managementUrl: string }) {
  switch (notice.kind) {
    case "available":
      return (
        <>
          <ReleaseNotesBody sections={notice.releaseNotes} />
          <NewChoicesPicker choices={notice.newChoices} selected={watch.selected} onToggle={watch.toggle} />
        </>
      );
    case "requested":
      return (
        <>
          <p>It starts at the updater&apos;s next check (last check <TimeAgo date={notice.checkedAt} />).</p>
          {notice.checkProblem ? <p>The last check failed: {notice.checkProblem}</p> : null}
        </>
      );
    case "updating":
      return (
        <>
          <p>{updatingText(notice.runsInProgress)}</p>
          <p>On the PC that runs PowerLoom, a window shows the update&apos;s log.</p>
        </>
      );
    case "restarting":
      return <p>This page reconnects when it is back.</p>;
    case "unreachable":
      return <p>It has been away for over 10 minutes during the update. On the PC that runs it, the update&apos;s log is in PowerLoom&apos;s logs folder.</p>;
    case "check-failing":
      return (
        <>
          <p>{notice.problem}</p>
          <p>Failing since <TimeAgo date={notice.since} />.</p>
        </>
      );
    case "updated":
      return (
        <>
          <p>{notice.message ?? "The new version runs."} Reload to use it.</p>
          {notice.replacedEdits.length > 0 ? <ReplacedEditsList edits={notice.replacedEdits} managementUrl={managementUrl} /> : null}
        </>
      );
    case "failed":
      return (
        <>
          <p>{notice.message ?? "The updater reported no reason."}</p>
          <NewChoicesPicker choices={notice.newChoices} selected={watch.selected} onToggle={watch.toggle} />
        </>
      );
    default:
      return null;
  }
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

function ReloadActions({ watch, hasReplacedEdits }: { watch: UpdateWatch; hasReplacedEdits: boolean }) {
  return (
    <>
      {hasReplacedEdits ? <button type="button" className="secondary" onClick={() => void watch.gotIt()}>Got it</button> : null}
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
