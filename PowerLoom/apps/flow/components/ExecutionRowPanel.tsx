"use client";

import { useEffect, useRef, useState } from "react";
import type { MentionHrefs } from "@powerloom/ui";
import { hasUnreadReplies, withKnownBodies } from "@/lib/executionBodies";
import { fetchExecution } from "@/lib/fetchExecution";
import type { ExecutionView } from "@/lib/views";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionReplies } from "./ExecutionReplies";
import { ExecutionSteps } from "./ExecutionSteps";
import { ExecutionWaitingItems } from "./ExecutionWaitingItems";

const POLL_MS = 3000;

interface ExecutionRowPanelProps {
  executionId: string;
  isRunning: boolean;
  agents: StepAgents;
  hrefs: MentionHrefs;
}

// What unfolds under an execution's line: its scheme (read when the line is opened, and again every few seconds while it runs).
export function ExecutionRowPanel({ executionId, isRunning, agents, hrefs }: ExecutionRowPanelProps) {
  const [view, setView] = useState<ExecutionView | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const shown = useRef<ExecutionView | null>(null);
  const shouldPoll = isRunning || view?.status === "running";

  useEffect(() => {
    let isCurrent = true;
    let isReading = false;
    const read = async (withBodies: boolean) => {
      isReading = true;

      const fresh = await readExecution(executionId, withBodies, shown.current);

      isReading = false;

      if (!isCurrent) {
        return;
      }

      if (fresh) {
        shown.current = fresh;
        setView(fresh);
        setIsMissing(false);
      } else {
        setIsMissing(true);
      }
    };

    void read(true);

    const tick = () => {
      if (!isReading && document.visibilityState === "visible") {
        void read(false);
      }
    };

    const timer = shouldPoll ? setInterval(tick, POLL_MS) : undefined;

    return () => {
      isCurrent = false;
      clearInterval(timer);
    };
  }, [executionId, shouldPoll]);

  return (
    <div className="execution-row-panel">
      {view === null && !isMissing && <div className="execution-row-loading" role="status" aria-label="Loading"><span className="loading-ring" /></div>}
      {isMissing && view === null && <p className="faint">This execution could not be read.</p>}
      {view !== null && <ExecutionWaitingItems execution={view} />}
      {view !== null && <ExecutionSteps view={view} agents={agents} framed={false} />}
      {view !== null && <ExecutionReplies sessions={view.runs.filter((run) => run.isLiveSession)} agents={agents} hrefs={hrefs} />}
    </div>
  );
}

// The opening read has the replies' texts; a tick reads without them and keeps the known ones, reading them only for a session that has just ended.
async function readExecution(executionId: string, withBodies: boolean, previous: ExecutionView | null): Promise<ExecutionView | null> {
  const fresh = await fetchExecution(executionId, { bodies: withBodies });

  if (fresh === null || withBodies) {
    return fresh;
  }

  const merged = withKnownBodies(fresh, previous);

  return hasUnreadReplies(merged) ? withKnownBodies(await fetchExecution(executionId, { bodies: true }) ?? merged, previous) : merged;
}
