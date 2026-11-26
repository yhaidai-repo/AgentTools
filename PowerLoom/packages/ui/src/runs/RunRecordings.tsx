import type { RunRecording } from "@powerloom/core";
import { Panel } from "../components/Panel";
import { formatBytes } from "../lib/format";

interface RunRecordingsProps {
  recordings: RunRecording[];
  /** The address the app serves one recording file at. */
  href: (recording: RunRecording) => string;
}

// A run's browser recordings case by case (KI-030): each video in a player, screenshots as images that open full size,
// the trace as a download for the Playwright trace viewer. The daily cleanup removes them after the retention days.
export function RunRecordings({ recordings, href }: RunRecordingsProps) {
  if (recordings.length === 0) {
    return null;
  }

  return (
    <Panel title={<span id="recordings">Recordings <small>{formatBytes(totalBytes(recordings))}</small></span>}>
      {caseNamesOf(recordings).map((caseName) => <CaseRecordings key={caseName} caseName={caseName} recordings={recordings.filter((recording) => recording.caseName === caseName)} href={href} />)}
    </Panel>
  );
}

function CaseRecordings({ caseName, recordings, href }: { caseName: string } & RunRecordingsProps) {
  return (
    <div className="recording-case">
      <h4>{caseName}</h4>
      {recordings.filter((recording) => recording.kind === "video").map((video) => <video key={video.file} className="recording-video" src={href(video)} controls preload="metadata" />)}
      <div className="recording-images">
        {recordings.filter((recording) => recording.kind === "image").map((image) => (
          <a key={image.file} href={href(image)} target="_blank" rel="noreferrer" title={image.file}>
            <img src={href(image)} alt={`${caseName}: ${image.file}`} loading="lazy" />
          </a>
        ))}
      </div>
      {recordings.filter((recording) => recording.kind === "trace").map((trace) => <a key={trace.file} className="recording-download" href={href(trace)} download>Trace {trace.file} · {formatBytes(trace.bytes)}</a>)}
    </div>
  );
}

function caseNamesOf(recordings: RunRecording[]): string[] {
  return [...new Set(recordings.map((recording) => recording.caseName))];
}

function totalBytes(recordings: RunRecording[]): number {
  return recordings.reduce((sum, recording) => sum + recording.bytes, 0);
}
