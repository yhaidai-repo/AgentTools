"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loom } from "@powerloom/ui";
import { fetchExecution } from "@/lib/fetchExecution";
import type { ExecutionView } from "@/lib/views";
import { executionUrl } from "@/lib/webUrl";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionSteps } from "./ExecutionSteps";

const POLL_MS = 3000;

interface ExecutionRowPanelProps {
  executionId: string;
  isRunning: boolean;
  agents: StepAgents;
}

// What unfolds under an execution's line: its scheme (read when the line is opened, and again every few seconds while it runs), with a link to its page.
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
      {view === null && !isMissing && <div className="execution-row-loading"><Loom size={28} /></div>}
      {isMissing && view === null && <p className="faint">This execution could not be read.</p>}
      {view !== null && <ExecutionSteps view={view} agents={agents} />}
      <Link href={executionUrl(executionId)} className="execution-row-open">Open the execution and its results ›</Link>
    </div>
  );
}
