import type { RecordingRef } from "@powerloom/core/src/models/RecordingRef";
import type { CaseResult } from "@powerloom/core/src/models/autotest/CaseResult";
import { recordingRefOf } from "@powerloom/core/src/recordings/recordingPaths";
import type { RunHrefs } from "../models/RunHrefs";
import { recordingHref } from "./recordingHref";

const MARKDOWN_SIGNS = /[\\`*_{}[\]()#+!|<>~]/g;

// The Recording cell of a result row as markdown: each file the case recorded as a link, a screenshot as a thumbnail that
// opens it, a file of another run (a case the report kept from an earlier run) behind that run's link. A path that is no
// recording of the browser service shows as its file name. Empty without files.
export function recordingCellOf(result: CaseResult, ownRunId: number | null, hrefs: RunHrefs): string {
  const refs = result.artifacts.map((path) => ({ path, ref: recordingRefOf(path) }));
  const runIds = [...new Set(refs.map(({ ref }) => ref?.runId ?? ownRunId))];

  return runIds.map((runId) => runGroup(refs.filter(({ ref }) => (ref?.runId ?? ownRunId) === runId), runId, ownRunId, hrefs)).join(" · ");
}

function runGroup(files: { path: string; ref: RecordingRef | null }[], runId: number | null, ownRunId: number | null, hrefs: RunHrefs): string {
  const links = files.map(({ path, ref }) => (ref ? recordingLink(ref, hrefs) : plainName(path))).join(", ");

  return runId !== null && runId !== ownRunId ? `[RUN-${runId}](${hrefs.run(runId)}#recordings): ${links}` : links;
}

// The parts of a recording's address pass the loader's name rule, so they hold nothing that markdown would read.
function recordingLink(ref: RecordingRef, hrefs: RunHrefs): string {
  const href = recordingHref(hrefs.run(ref.runId), ref);

  return ref.kind === "image" ? `[![${ref.file}](${href})](${href})` : `[${ref.file}](${href})`;
}

function plainName(path: string): string {
  return (path.split("/").pop() ?? "").replace(MARKDOWN_SIGNS, "\\$&");
}
