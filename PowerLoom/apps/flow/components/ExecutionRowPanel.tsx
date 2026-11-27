"use client";

import { useEffect, useState } from "react";
import { fetchExecution } from "@/lib/fetchExecution";
import type { ExecutionView } from "@/lib/views";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionSteps } from "./ExecutionSteps";

const POLL_MS = 3000;

interface ExecutionRowPanelProps {
  executionId: string;
  isRunning: boolean;
  agents: StepAgents;
}

// What unfolds under an execution's line: its scheme (read when the line is opened, and again every few seconds while it runs).
export function ExecutionRowPanel({ executionId, isRunning, agents }: ExecutionRowPanelProps) {
  const [view, setView] = useState<ExecutionView | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const shouldPoll = isRunning || view?.status === "running";

  useEffect(() => {
    let isCurrent = true;
    const read = async () => {
      const fresh = await fetchExecution(executionId);

      if (!isCurrent) {
        return;
      }

      if (fresh) {
        setView(fresh);
        setIsMissing(false);
      } else {
        setIsMissing(true);
      }
    };

    void read();

    const timer = shouldPoll ? setInterval(() => void read(), POLL_MS) : undefined;

    return () => {
      isCurrent = false;
      clearInterval(timer);
    };
  }, [executionId, shouldPoll]);

  return (
    <div className="execution-row-panel">
      {view === null && !isMissing && <div className="execution-row-loading" role="status" aria-label="Loading"><span className="loading-ring" /></div>}
      {isMissing && view === null && <p className="faint">This execution could not be read.</p>}
      {view !== null && <ExecutionSteps view={view} agents={agents} framed={false} />}
    </div>
  );
}
