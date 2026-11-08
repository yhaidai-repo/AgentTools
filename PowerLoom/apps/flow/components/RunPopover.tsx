"use client";

import type { FlowTarget } from "@powerloom/core/src/models/FlowTarget";
import { noticeDialog } from "@powerloom/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { runFlowAction } from "@/app/actions";
import { runPicks } from "@/lib/runPicks";
import type { RunTargets } from "@/lib/targets";
import type { PopoverAnchor } from "@/models/PopoverAnchor";
import type { RunPick } from "@/models/RunPick";

const POPOVER_WIDTH = 320;
const WINDOW_MARGIN = 16;
const ANCHOR_GAP = 6;

// Run a flow from its header's ▶ (user decision 2026-11-09): a small glass panel under the button with a search over the
// vault's open agent tasks (and PBIs, with active Azure DevOps; lists from /api/targets). A row starts the run at once,
// with the task's approval (a PBI run asks), and the browser goes to the execution's page; "+ New task" opens Flow's New
// task page for this flow. Esc or a click outside closes it.
export function RunPopover({ flowId, anchor, onClose }: { flowId: string; anchor: PopoverAnchor; onClose: () => void }) {
  const router = useRouter();
  const panel = useRef<HTMLDivElement>(null);
  const targets = useRunTargets(onClose);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const picks = useMemo(() => (targets ? runPicks(targets, search) : []), [targets, search]);

  useOutsideClick(panel, onClose);

  const start = async (target: FlowTarget) => {
    setBusy(true);

    const outcome = await runFlowAction(flowId, target);

    if (!outcome.ok) {
      setBusy(false);
      await noticeDialog(outcome.error);

      return;
    }

    router.push(`/executions/${encodeURIComponent(outcome.value.executionId)}`);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      onClose();
    }
  };

  return (
    <div ref={panel} className="run-popover glass" style={{ top: anchor.top + ANCHOR_GAP, left: leftInWindow(anchor.left) }} role="dialog" aria-label="Run" onKeyDown={onKeyDown}>
      <input className="run-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks" aria-label="Search tasks" autoFocus />
      <div className="run-picks">
        {!targets && <p className="muted">Loading…</p>}
        {targets && picks.length === 0 && <p className="muted">No open agent task matches.</p>}
        {picks.map((pick) => <PickRow key={pick.id} pick={pick} disabled={busy} onPick={() => void start(pick.target)} />)}
        <Link className="run-pick new-task" href={`/tasks/new?flow=${encodeURIComponent(flowId)}`}>+ New task</Link>
      </div>
    </div>
  );
}

function PickRow({ pick, disabled, onPick }: { pick: RunPick; disabled: boolean; onPick: () => void }) {
  return (
    <button type="button" className="run-pick" onClick={onPick} disabled={disabled}>
      <span className="id">{pick.id}</span>
      <span className="title">{pick.title}</span>
      <span className="kind">{pick.kind}</span>
    </button>
  );
}

// The vault's targets, read once when the popover opens; a failed read is told and closes it.
function useRunTargets(onFailed: () => void): RunTargets | null {
  const [targets, setTargets] = useState<RunTargets | null>(null);

  useEffect(() => {
    let cancelled = false;

    loadTargets()
      .then((loaded) => {
        if (!cancelled) {
          setTargets(loaded);
        }
      })
      .catch(async (cause: unknown) => {
        if (cancelled) {
          return;
        }

        await noticeDialog(cause instanceof Error ? cause.message : String(cause));
        onFailed();
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return targets;
}

async function loadTargets(): Promise<RunTargets> {
  const response = await fetch("/api/targets", { cache: "no-store" });

  if (!response.ok) {
    throw new Error(`The targets could not be read (${response.status}).`);
  }

  return (await response.json()) as RunTargets;
}

// A press anywhere outside the panel closes it; the capture phase sees it before the canvas handles it.
function useOutsideClick(panel: RefObject<HTMLDivElement | null>, onOutside: () => void) {
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) {
        onOutside();
      }
    };

    document.addEventListener("pointerdown", onPointerDown, true);

    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [panel, onOutside]);
}

function leftInWindow(left: number): number {
  return Math.max(WINDOW_MARGIN, Math.min(left, window.innerWidth - POPOVER_WIDTH - WINDOW_MARGIN));
}
