import Link from "next/link";
import { RunTimer } from "./RunTimer";

interface RunningRun {
  id: number;
  itemId: string | null;
  startedAt: Date;
}

interface RunningStripProps {
  run: RunningRun;
  /** The agent's name: its label, or its id when it is no longer configured. */
  agentLabel: string;
  /** The task's page, when the strip is not on it already. */
  itemHref: string | null;
  /** The run's page. */
  runHref: string;
}

// While an agent works (user request 2026-10-18): a spinning ring, which agent on which task, a timer that counts up,
// and a soft light sweeping the strip; the run's live trace is one click away. The agent shows by its label (run 4528
// showed its id), or by its id when it is no longer configured.
export function RunningStrip({ run, agentLabel, itemHref, runHref }: RunningStripProps) {
  return (
    <div className="running-strip">
      <span className="running-orbit" aria-hidden="true" />
      <span className="running-what">
        <b>{agentLabel}</b> is working{run.itemId && itemHref ? <> on <Link href={itemHref}>{run.itemId}</Link></> : null}
      </span>
      <RunTimer since={run.startedAt} />
      <Link href={runHref}>Watch run ↗</Link>
    </div>
  );
}
