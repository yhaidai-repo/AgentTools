"use client";

import type { UpdateRequestAnswer, UpdateStatus } from "@powerloom/core";
import { useEffect, useState } from "react";
import { choicesOf, chosenNames, installFor, toggleChoice } from "../lib/newChoices";
import { isUpdateActive, updateNotice } from "../lib/updateNotice";
import type { UpdateNotice } from "../models/UpdateNotice";

const IDLE_POLL_MS = 60_000;
const ACTIVE_POLL_MS = 5_000;
const LATER_COMMIT_KEY = "powerloom.update.later";
const LATER_PROBLEM_KEY = "powerloom.update.laterProblem";
const UNREACHABLE = "PowerLoom can't be reached. Try again in a moment.";

export interface UpdateWatch {
  notice: UpdateNotice;
  error: string | null;
  isRequesting: boolean;
  /** The names of the new choices ticked beside Update: the installed ones, until the user unticks them, and the ones the user ticks. */
  selected: string[];
  toggle: (name: string) => void;
  request: () => Promise<void>;
  later: () => void;
  close: () => void;
  /** "Got it" on the replaced edits: PowerLoom stops listing them. */
  gotIt: () => Promise<void>;
}

// The update popup's state: it asks its app's /api/update every minute (only while the tab is visible) and every few
// seconds while an update goes on, so it notices PowerLoom restarting and coming back. A failed answer keeps the last
// status shown. `requestUpdate` (given the names ticked), `dismissReplacedEdits`: the app's server actions.
export function useUpdateWatch(requestUpdate: (install: string[]) => Promise<UpdateRequestAnswer>, dismissReplacedEdits?: () => Promise<UpdateStatus | null>): UpdateWatch {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [unreachableSinceMs, setUnreachableSinceMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [sawUpdate, setSawUpdate] = useState(false);
  const [laterCommit, setLaterCommit] = useState<string | null>(null);
  const [laterProblem, setLaterProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);
  const [toggled, setToggled] = useState<string[]>([]);
  const notice = updateNotice({ status, unreachableSinceMs, sawUpdate, laterCommit, laterProblem, nowMs });
  const isActive = isUpdateActive(notice);

  const show = (next: UpdateStatus | null) => {
    const now = Date.now();

    setNowMs(now);

    if (!next) {
      setUnreachableSinceMs((since) => since ?? now);

      return;
    }

    setUnreachableSinceMs(null);
    setStatus(next);

    if (isInProgress(next)) {
      setSawUpdate(true);
    }
  };

  useEffect(() => {
    setLaterCommit(localStorage.getItem(LATER_COMMIT_KEY));
    setLaterProblem(localStorage.getItem(LATER_PROBLEM_KEY));
  }, []);
  useEffect(() => pollUpdateStatus(isActive, show), [isActive]);

  const request = async () => {
    setIsRequesting(true);
    const answer = await sendUpdateRequest(requestUpdate, installFor(notice, toggled));

    setIsRequesting(false);
    setError(answer.ok ? null : answer.message);

    if (answer.status) {
      show(answer.status);
    }
  };

  const later = () => {
    if (notice.kind === "check-failing") {
      remember(LATER_PROBLEM_KEY, notice.since);
      setLaterProblem(notice.since);

      return;
    }

    const commit = status?.latestCommit ?? null;

    remember(LATER_COMMIT_KEY, commit);
    setLaterCommit(commit);
  };

  const gotIt = async () => {
    const next = dismissReplacedEdits ? await dismissAnswer(dismissReplacedEdits) : null;

    if (next) {
      show(next);
    }
  };

  return { notice, error, isRequesting, selected: chosenNames(choicesOf(notice), toggled), toggle: (name) => setToggled((current) => toggleChoice(current, name)), request, later, close: () => setSawUpdate(false), gotIt };
}

function isInProgress(status: UpdateStatus): boolean {
  return status.phase === "requested" || status.phase === "updating";
}

function remember(key: string, value: string | null): void {
  if (value) {
    localStorage.setItem(key, value);
  }
}

function pollUpdateStatus(isActive: boolean, onStatus: (status: UpdateStatus | null) => void): () => void {
  let isStopped = false;

  const poll = async () => {
    if (!isActive && document.visibilityState !== "visible") {
      return;
    }

    const next = await fetchUpdateStatus();

    if (!isStopped) {
      onStatus(next);
    }
  };

  void poll();
  const timer = setInterval(poll, isActive ? ACTIVE_POLL_MS : IDLE_POLL_MS);

  return () => {
    isStopped = true;
    clearInterval(timer);
  };
}

// Null while the web or PowerLoom restarts.
async function fetchUpdateStatus(): Promise<UpdateStatus | null> {
  try {
    const response = await fetch("/api/update", { cache: "no-store" });

    return response.ok ? ((await response.json()) as { status: UpdateStatus | null }).status : null;
  } catch {
    return null;
  }
}

// The app itself may be restarting, and then the action can't be reached at all.
async function sendUpdateRequest(requestUpdate: (install: string[]) => Promise<UpdateRequestAnswer>, install: string[]): Promise<UpdateRequestAnswer> {
  try {
    return await requestUpdate(install);
  } catch {
    return { ok: false, message: UNREACHABLE, status: null };
  }
}

async function dismissAnswer(dismiss: () => Promise<UpdateStatus | null>): Promise<UpdateStatus | null> {
  try {
    return await dismiss();
  } catch {
    return null;
  }
}
