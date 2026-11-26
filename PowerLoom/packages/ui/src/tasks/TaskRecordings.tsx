import type { RecordingKind, RunRecording, TaskRunRecordings } from "@powerloom/core";
import Link from "next/link";
import { formatBytes } from "../lib/format";
import type { TaskHrefs } from "../models/TaskHrefs";

const KIND_NAMES: Record<RecordingKind, string> = { video: "videos", image: "screenshots", trace: "traces" };

// The browser recordings of a task's runs (KI-030), one row per run that left some, linking to the run page's player.
export function TaskRecordings({ runs, hrefs }: { runs: TaskRunRecordings[]; hrefs: TaskHrefs }) {
  const recorded = runs.filter((run) => run.recordings.length > 0);

  if (recorded.length === 0) {
    return null;
  }

  return (
    <section className="card result-section">
      <h2>Recordings</h2>
      <div className="item-rows">
        {recorded.map((run) => (
          <div key={run.runId} className="item-row">
            <span className="dot ok" />
            <Link href={`${hrefs.run(run.runId)}#recordings`} className="id">RUN-{run.runId}</Link>
            <span className="item-title">{countsText(run.recordings)}</span>
            <span className="item-state">{formatBytes(run.recordings.reduce((sum, recording) => sum + recording.bytes, 0))}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function countsText(recordings: RunRecording[]): string {
  const kinds = Object.keys(KIND_NAMES) as RecordingKind[];

  return kinds.map((kind) => ({ kind, count: recordings.filter((recording) => recording.kind === kind).length })).filter((entry) => entry.count > 0).map((entry) => `${entry.count} ${KIND_NAMES[entry.kind]}`).join(" · ");
}
