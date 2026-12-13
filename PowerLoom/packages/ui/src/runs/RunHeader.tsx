import type { UsageRecord } from "@agenttools/usage";
import type { AgentRunRow, ConversationFacts, RunListRow } from "@powerloom/core";
import type { RunTurnLimits } from "@powerloom/core/src/models/RunTurnLimits";
import { runWallMs } from "@powerloom/core/src/agentStats/runWallTime";
import { modelLabelOf } from "@powerloom/core/src/modelLabel";
import Link from "next/link";
import type { ReactNode } from "react";
import { AgentTag } from "../components/AgentTag";
import { TimeAgo } from "../components/TimeAgo";
import { WorkEffortStats } from "../components/work/WorkEffortStats";
import { WorkFact } from "../components/work/WorkFact";
import { WorkHeader } from "../components/work/WorkHeader";
import { WorkStat } from "../components/work/WorkStat";
import { agentLabelOf } from "../lib/agentLabel";
import { formatDuration, formatTokens, upperFirst } from "../lib/format";
import { runCostNote } from "../lib/runCostNote";
import { runWorkStatus } from "../lib/workStatus";
import type { AgentColorSource } from "../models/AgentColorSource";
import type { Crumb } from "../models/Crumb";
import type { RunHrefs } from "../models/RunHrefs";
import type { Station } from "../models/Station";
import type { WorkStatus } from "../models/WorkStatus";
import type { WorkTotals } from "../models/WorkTotals";
import { StationLine } from "../StationLine";
import { ConversationFactsView } from "./ConversationFactsView";
import { HrefLink } from "../components/HrefLink";

interface RunHeaderProps {
  run: AgentRunRow;
  task: RunListRow["task"];
  usage?: UsageRecord;
  turns: RunTurnLimits;
  palette: AgentColorSource[];
  /** Where the page sits: the app's lists above it, the run itself last. */
  crumbs: Crumb[];
  hrefs: RunHrefs;
  conversation: ConversationFacts | null;
  /** Continue and Re-run, or Stop while the run goes: the app's own buttons. */
  rerun: ReactNode;
}

// A run on the shared work header (headers standard, user decision 2026-11-28): its agent and outcome, the task it worked
// on, Continue and Re-run (Stop while it runs) and Download (the run as one file), its facts, numbers and way from queued to outcome.
export function RunHeader({ run, task, usage, turns, palette, crumbs, hrefs, conversation, rerun }: RunHeaderProps) {
  const status = runWorkStatus(run.outcome);
  const isRunning = status.tone === "running";
  const download = <a className="button secondary" href={`${hrefs.run(run.id)}/export`} download title="The whole run as one JSON file: input, outcome, task, usage, the uncut trace and its logs">Download</a>;

  return (
    <WorkHeader
      crumbs={crumbs}
      id={`RUN-${run.id}`}
      kind={<AgentTag agent={run.stage} palette={palette} />}
      status={status}
      title={task?.title ?? `${agentLabelOf(palette, run.stage)} run`}
      actions={<>{rerun}{download}</>}
      facts={{
        context: <RunContextFacts run={run} task={task} hrefs={hrefs} />,
        own: <RunOwnFacts run={run} conversation={conversation} hrefs={hrefs} />,
        time: <WorkFact label="Started"><span className="mono"><TimeAgo date={run.startedAt} /></span></WorkFact>,
      }}
      stats={(usage || turns.subAgents > 0) && <RunStats run={run} usage={usage} turns={turns} />}
      track={<StationLine stations={runStations(status, run)} running={isRunning} />}
    />
  );
}

function RunContextFacts({ run, task, hrefs }: Pick<RunHeaderProps, "run" | "task" | "hrefs">) {
  return (
    <>
      {task && <WorkFact label="Task"><Link href={hrefs.task(task)}>{task.id}</Link></WorkFact>}
      {run.pbiId && <WorkFact label="PBI"><HrefLink href={hrefs.pbi(run.pbiId)}>PBI-{run.pbiId}</HrefLink></WorkFact>}
      {run.parentRunId && <WorkFact label="Started by"><Link href={hrefs.run(run.parentRunId)}>RUN-{run.parentRunId}</Link></WorkFact>}
    </>
  );
}

function RunOwnFacts({ run, conversation, hrefs }: Pick<RunHeaderProps, "run" | "conversation" | "hrefs">) {
  return (
    <>
      <WorkFact label="Model"><span className="mono">{run.model ? modelLabelOf(run.model) : "–"}</span></WorkFact>
      <WorkFact label="Prompt"><span className="mono">{run.promptVersion ?? "–"}</span></WorkFact>
      {conversation && <ConversationFactsView facts={conversation} hrefs={hrefs} />}
    </>
  );
}

// Turns, tokens and cost of the main agent exist once the run ended (its usage record is written then); sub-agents' turns
// show while it runs.
function RunStats({ run, usage, turns }: { run: AgentRunRow; usage?: UsageRecord; turns: RunTurnLimits }) {
  return (
    <>
      {usage && <WorkStat label="Turns" value={String(usage.turns)} note={turns.maxTurns === null ? undefined : `of ${turns.maxTurns}`} hint="The main agent's turns against the run's limit; sub-agents' turns don't count" />}
      {turns.subAgents > 0 && <SubAgentTurnsStat turns={turns} />}
      {usage && <WorkEffortStats totals={runTotals(run, usage)} showRuns={false} costHint={runCostHint(usage)} />}
    </>
  );
}

function SubAgentTurnsStat({ turns }: { turns: RunTurnLimits }) {
  const cap = turns.subAgentMaxTurns === null ? "" : `; each is capped at ${turns.subAgentMaxTurns}`;

  return <WorkStat label="Sub-agent turns" value={String(turns.subAgentTurns)} note={`in ${turns.subAgents}`} hint={`All sub-agents' turns together${cap}`} />;
}

function runTotals(run: AgentRunRow, usage: UsageRecord): WorkTotals {
  const tokens = usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;

  return { runs: 1, tokens, costUsd: usage.costUsd, accountingComplete: usage.accountingComplete, durationMs: runWallMs(run, new Date()), workingMs: usage.durationMs };
}

// The token split, then why the cost is an estimate or what the provider reported.
function runCostHint(usage: UsageRecord): string {
  const split = `in ${formatTokens(usage.inputTokens)} · out ${formatTokens(usage.outputTokens)} · cache ${formatTokens(usage.cacheReadTokens)} / ${formatTokens(usage.cacheWriteTokens)}`;

  return [split, runCostNote(usage)].filter(Boolean).join("\n");
}

function runStations(status: WorkStatus, run: AgentRunRow): Station[] {
  const isRunning = status.tone === "running";
  const took = formatDuration(runWallMs(run, new Date()));

  return [
    { key: "queued", name: "Queued", state: "passed", detail: "", note: null },
    { key: "running", name: "Running", state: isRunning ? "current" : "passed", detail: took, note: null },
    outcomeStation(status),
  ];
}

// While the run goes its outcome is still ahead, so it has no name of its own yet.
function outcomeStation(status: WorkStatus): Station {
  const station = { key: "outcome", detail: "", note: null };

  if (status.tone === "running") {
    return { ...station, name: "Outcome", state: "ahead" };
  }

  const name = upperFirst(status.label);

  return { ...station, name, state: status.tone === "bad" ? "failed" : "current" };
}
