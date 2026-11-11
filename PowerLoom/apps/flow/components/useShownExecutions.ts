"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { latestExecutionId } from "@/lib/executionLists";
import { shownExecutionId } from "@/lib/executionPager";
import { fetchExecution } from "@/lib/fetchExecution";
import type { ExecutionView } from "@/lib/views";
import type { ExecutionFrameView } from "@/models/ExecutionFrameView";
import type { FlowExecutionList } from "@/models/FlowExecutionList";

const POLL_MS = 3000;
const REFRESH_MS = 30_000;

// The executions the frames show and how they stay fresh. Each frame opens on its flow's newest (drawn by the page); the
// pager fetches an older one on demand and keeps it until the viewer pages back to the newest, which then follows new
// executions again. The shown executions that run are asked for every three seconds (like the execution page), and the
// page is drawn again every thirty seconds to pick up new executions; both stay quiet while the tab is hidden.
export function useShownExecutions(lists: readonly FlowExecutionList[], latest: readonly ExecutionView[]): { frames: ExecutionFrameView[]; show(flowId: string, executionId: string): Promise<void>; reload(executionId: string): Promise<void>; follow(flowId: string): void } {
  const router = useRouter();
  const [views, setViews] = useState<Readonly<Record<string, ExecutionView>>>(() => byId(latest));
  const [chosen, setChosen] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const merge = useCallback((fresh: readonly ExecutionView[]) => setViews((current) => ({ ...current, ...byId(fresh) })), []);
  const refresh = useCallback(() => router.refresh(), [router]);
  const frames = useMemo(() => lists.flatMap((list) => frameOf(list, views, chosen[list.flowId], busy)), [lists, views, chosen, busy]);

  useEffect(() => merge(latest), [latest, merge]);
  useRunningPoll(frames, merge);
  useWhileVisible(REFRESH_MS, refresh);

  const choose = useCallback((flowId: string, executionId: string) => {
    const isNewest = lists.some((list) => list.flowId === flowId && latestExecutionId(list) === executionId);

    setChosen((current) => withChoice(current, flowId, isNewest ? null : executionId));
  }, [lists]);

  const show = useCallback(async (flowId: string, executionId: string) => {
    if (views[executionId]) {
      choose(flowId, executionId);

      return;
    }

    setBusy((current) => new Set([...current, flowId]));

    const view = await fetchExecution(executionId);

    setBusy((current) => new Set([...current].filter((id) => id !== flowId)));

    if (view) {
      merge([view]);
      choose(flowId, executionId);
    }
  }, [views, merge, choose]);

  // After an action on an execution (a re-run): it is read again, and the page with it.
  const reload = useCallback(async (executionId: string) => {
    const view = await fetchExecution(executionId);

    if (view) {
      merge([view]);
    }

    refresh();
  }, [merge, refresh]);

  // After a start over: the card follows its flow's newest execution again, which the page read finds.
  const follow = useCallback((flowId: string) => {
    setChosen((current) => withChoice(current, flowId, null));
    refresh();
  }, [refresh]);

  return { frames, show, reload, follow };
}

function frameOf(list: FlowExecutionList, views: Readonly<Record<string, ExecutionView>>, chosenId: string | undefined, busy: ReadonlySet<string>): ExecutionFrameView[] {
  const shownId = shownExecutionId(list.executions, chosenId);
  const view = shownId === null ? undefined : views[shownId];

  return view ? [{ list, view, busy: busy.has(list.flowId) }] : [];
}

/** The viewer's choice for one frame; null forgets it, and the frame follows its flow's newest execution. */
function withChoice(chosen: Readonly<Record<string, string>>, flowId: string, executionId: string | null): Readonly<Record<string, string>> {
  const { [flowId]: _forgotten, ...others } = chosen;

  return executionId === null ? others : { ...others, [flowId]: executionId };
}

function useRunningPoll(frames: readonly ExecutionFrameView[], merge: (fresh: readonly ExecutionView[]) => void) {
  const runningIds = frames.filter((frame) => frame.view.status === "running").map((frame) => frame.view.id).join(" ");

  useEffect(() => {
    if (runningIds === "") {
      return undefined;
    }

    const timer = setInterval(() => void pollOnce(runningIds.split(" "), merge), POLL_MS);

    return () => clearInterval(timer);
  }, [runningIds, merge]);
}

async function pollOnce(ids: readonly string[], merge: (fresh: readonly ExecutionView[]) => void) {
  if (document.visibilityState !== "visible") {
    return;
  }

  const fresh = await Promise.all(ids.map(fetchExecution));

  merge(fresh.filter((view): view is ExecutionView => view !== null));
}

function useWhileVisible(intervalMs: number, action: () => void) {
  useEffect(() => {
    const timer = setInterval(() => runIfVisible(action), intervalMs);

    return () => clearInterval(timer);
  }, [intervalMs, action]);
}

function runIfVisible(action: () => void) {
  if (document.visibilityState === "visible") {
    action();
  }
}

function byId(views: readonly ExecutionView[]): Record<string, ExecutionView> {
  return Object.fromEntries(views.map((view) => [view.id, view]));
}
