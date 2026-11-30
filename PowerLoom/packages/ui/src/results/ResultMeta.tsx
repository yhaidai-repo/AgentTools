import type { ResultVersion } from "@powerloom/core/src/models/ResultVersion";
import Link from "next/link";
import { TimeAgo } from "../components/TimeAgo";
import { agentLabelOf } from "../lib/agentLabel";
import type { AgentColorSource } from "../models/AgentColorSource";
import type { TaskHrefs } from "../models/TaskHrefs";
import { HrefLink } from "../components/HrefLink";

// The version, who wrote it and when, and the way to its full page. A run result is labelled by its run, so its label
// is the run link.
export function ResultMeta({ version, hrefs, agents = [], withOpen = true }: { version: ResultVersion; hrefs: Pick<TaskHrefs, "run" | "result">; agents?: readonly AgentColorSource[]; withOpen?: boolean }) {
  const runHref = version.runId === null ? null : hrefs.run(version.runId);
  const labelIsRun = version.kind === "run";

  return (
    <p className="result-meta">
      {labelIsRun && runHref ? <Link href={runHref} className="result-version">{version.label}</Link> : <span className="result-version">{version.label}</span>}
      {version.agent && <span>{agentLabelOf(agents, version.agent)}</span>}
      {!labelIsRun && runHref && <Link href={runHref}>RUN-{version.runId}</Link>}
      <TimeAgo date={version.at} />
      {version.status && version.status !== "final" && <span className={`result-status status-${version.status}`}>{version.status}</span>}
      {withOpen && <HrefLink href={hrefs.result(version)} className="result-open">Open full page ↗</HrefLink>}
    </p>
  );
}
