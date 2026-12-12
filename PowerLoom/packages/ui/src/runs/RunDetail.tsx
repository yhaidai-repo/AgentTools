import type { StoredTraceEvent } from "@agenttools/usage";
import type { RunPageData, RunRecording, RunSessionTrace } from "@powerloom/core";
import { MAIN_SESSION_ID } from "@powerloom/core/src/agentRuns/runSessions";
import type { ReactNode } from "react";
import { AutoRefresh } from "../components/AutoRefresh";
import { LocalNote } from "../components/LocalNote";
import { Panel } from "../components/Panel";
import { CoordinationRecordLists } from "./CoordinationRecordLists";
import { upperFirst } from "../lib/format";
import { traceCountLabel } from "../lib/traceCountLabel";
import { runWorkStatus } from "../lib/workStatus";
import { runEndPanel } from "../lib/runOutcomes";
import { outputProducers } from "../lib/sessionLooks";
import type { AgentColorSource } from "../models/AgentColorSource";
import type { Crumb } from "../models/Crumb";
import type { RunHrefs } from "../models/RunHrefs";
import { RunCaptures } from "./RunCaptures";
import { RunAgentSessions } from "./RunAgentSessions";
import { RunFailureReports } from "./RunFailureReports";
import { RunHeader } from "./RunHeader";
import { RunOutputs } from "./RunOutputs";
import { RunRecordings } from "./RunRecordings";
import { SessionTraceView } from "./SessionTraceView";
import { TraceView } from "./TraceView";

// Beyond this many events a run with sub-sessions sends the browser only its main session's events; the others load when
// opened. The server reads no more than this many, the run's last.
const LARGE_TRACE_EVENTS = 1500;
const RUN_REFRESH_MS = 10_000;

interface RunDetailProps {
  data: RunPageData;
  palette: AgentColorSource[];
  /** Where the page sits: the app's lists above it, the run itself last. */
  crumbs: Crumb[];
  hrefs: RunHrefs;
  /** Continue and Re-run, or Stop while the run goes: the app's own buttons. */
  rerun: ReactNode;
  /** The app's server action that loads a run's events, one session's or all. */
  loadRunEvents: (runId: number, sessionId?: string) => Promise<StoredTraceEvent[]>;
  noteHref?: (vault: string, path: string) => string | null;
  /** The run's browser recordings, from an app that can read them; each file is served at the run's address plus /recordings/<case>/<file>. */
  recordings?: RunRecording[];
}

// One run, the same page in every app (KI-025): its header, then the body as wide as it (user, 2026-11-28: the header
// was full width, the body a narrow column): a failure first, its outputs with the first message folded under them
// (user, 2026-11-29: side by side left a lone box beside them), the other panels, and the trace across the page. A run whose agent started sub-agents shows its trace by session (user decision
// 2026-10-28); one without looks as before.
export function RunDetail({ data, palette, crumbs, hrefs, rerun, loadRunEvents, noteHref, recordings = [] }: RunDetailProps) {
  const { run, task, usage, trace, sessions, conversation } = data;
  const hasSubSessions = sessions.sessions.length > 1;
  const isLarge = data.totalEvents > LARGE_TRACE_EVENTS;
  const endPanel = runEndPanel(run.outcome);
  const continues = run.continuesRunId ? { id: run.continuesRunId, href: hrefs.run(run.continuesRunId) } : null;

  return (
    <>
      <AutoRefresh active={run.outcome === "running"} intervalMs={RUN_REFRESH_MS} />
      <RunHeader run={run} task={task} usage={usage} turns={data.turnLimits} palette={palette} crumbs={crumbs} hrefs={hrefs} conversation={conversation} rerun={rerun} />
      <div className="run-body">
        {endPanel && <section className={`panel run-end-panel${endPanel.tone ? ` tone-${endPanel.tone}` : ""}`}><h3>{endPanel.title} <small>{upperFirst(runWorkStatus(run.outcome).label)}</small></h3><p className="panel-body">{run.error ? <LocalNote text={run.error} /> : "no message"}</p></section>}
        <Panel title="Outputs">
          <RunOutputs outputs={data.outputs} producers={hasSubSessions ? outputProducers(sessions, run.outputs ?? []) : {}} hrefs={hrefs} noteHref={noteHref} />
          <details className="run-input-fold">
            <summary><span className="fold-mark" aria-hidden="true">›</span>Input <small>{run.continuesRunId ? "continuation note" : "first message"}</small></summary>
            <pre className="run-input">{run.input ?? "–"}</pre>
          </details>
        </Panel>
        <RunRecordings recordings={recordings} href={(recording) => recordingHref(hrefs.run(run.id), recording)} />
        <RunAgentSessions agentSessions={data.agentSessions} hrefs={hrefs} loadRunEvents={loadRunEvents} isLive={run.outcome === "running"} sharedError={run.error} agents={palette} />
        {data.coordination && <Panel title="Plan and decisions"><CoordinationRecordLists record={data.coordination} hrefs={hrefs} /></Panel>}
        <RunCaptures captures={data.captures} />
        <RunFailureReports reports={data.reports} />
        <Panel title={<span>Trace <small>{traceCountLabel(trace.length, data.totalEvents)}</small></span>}>
          {hasSubSessions ? <SessionTraceView runId={run.id} sessions={sessions.sessions} events={isLarge ? mainEvents(sessions) : sessions.events} complete={!isLarge} continues={continues} loadRunEvents={loadRunEvents} /> : <TraceView events={trace} />}
        </Panel>
      </div>
    </>
  );
}

function recordingHref(runHref: string, recording: RunRecording): string {
  const fileParts = recording.file.split("/").map(encodeURIComponent);

  return `${runHref}/recordings/${encodeURIComponent(recording.caseName)}/${fileParts.join("/")}`;
}

function mainEvents(sessions: RunSessionTrace): RunSessionTrace["events"] {
  return { [MAIN_SESSION_ID]: sessions.events[MAIN_SESSION_ID] };
}
