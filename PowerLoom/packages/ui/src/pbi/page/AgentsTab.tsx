import type { AgentResult } from "@powerloom/core/src/models/AgentResult";
import type { ResultSet } from "@powerloom/core/src/models/ResultSet";
import type { ResultVersion } from "@powerloom/core/src/models/ResultVersion";
import type { SkillSummary } from "@powerloom/core/src/models/SkillSummary";
import type { PbiDetail } from "@powerloom/core/src/pbiPage/pbiDetail";
import { versionKey } from "@powerloom/core/src/results/resultLinks";
import { isResultKind } from "@powerloom/core/src/tasks/items";
import type { ReactNode } from "react";
import { HrefLink } from "../../components/HrefLink";
import { LocalTime } from "../../components/LocalTime";
import { Panel } from "../../components/Panel";
import { agentLabelOf } from "../../lib/agentLabel";
import { agentTimeHint } from "../../lib/agentTimeHint";
import { formatDuration, formatUsd } from "../../lib/format";
import type { AgentColorSource } from "../../models/AgentColorSource";
import type { PbiPageActions } from "../../models/PbiPageActions";
import type { PbiPageHrefs } from "../../models/PbiPageHrefs";
import { ResultBlock } from "../../results/ResultBlock";
import { ChildItemRows } from "../ChildItemRows";
import { ItemList } from "../ItemList";
import { PbiBranchForm } from "./PbiBranchForm";
import { PbiReposForm } from "./PbiReposForm";
import { PbiSkills } from "./PbiSkills";

type DraftRow = PbiDetail["drafts"][number];

// Every state but merged (and rejected, which is a human task instead) blocks the other agents.
const DRAFT_STATES: Record<string, string> = {
  pending: "not written yet: blocks the other agents",
  created: "in draft/, waiting to be verified and merged: blocks the other agents",
  appended: "in draft/, waiting to be verified and merged: blocks the other agents",
  merged: "merged into the docs vault",
};

interface AgentsTabProps {
  detail: PbiDetail;
  resultSets: ResultSet[];
  /** The names of the vault's enabled repos: what the repo list can be saved with. */
  repoCatalog: string[];
  skillCatalog: SkillSummary[];
  agents: AgentColorSource[];
  /** The result version in the URL. */
  chosen: string | undefined;
  hrefs: PbiPageHrefs;
  actions: PbiPageActions;
  /** An app's own panels at the top of the side column. */
  side?: ReactNode;
  loadResult: (kind: ResultVersion["kind"], id: string) => Promise<AgentResult | null>;
}

// What the agents made of the PBI (user decision 2026-10-18: the first tab, in two columns): each result under its task
// with its versions behind a picker (user decision 2026-10-21) and every question and task in the main column; the
// runs, repos, work branch and skills beside them.
export function AgentsTab({ detail, resultSets, repoCatalog, skillCatalog, agents, chosen, hrefs, actions, side, loadResult }: AgentsTabProps) {
  const { adoId } = detail.pbi;
  const hrefOf = (version: ResultVersion) => `${hrefs.task.pbi(adoId)}?tab=agents&v=${encodeURIComponent(versionKey(version))}`;

  return (
    <div className="pbi-columns">
      <div>
        {resultSets.map((set) => <Panel key={set.key} title={<SetTitle set={set} hrefs={hrefs} />} aside={<VersionCount set={set} />}><ResultBlock set={set} chosen={chosen} hrefOf={hrefOf} hrefs={hrefs.task} loadResult={loadResult} agents={agents} /></Panel>)}
        <QuestionsAndTasks detail={detail} hrefs={hrefs} />
      </div>
      <div>
        {side}
        <Runs detail={detail} agents={agents} hrefs={hrefs} />
        <Panel title={<span id="repos">Repos</span>} aside={<small>what research and planning clone</small>}>
          {/* Keyed by the saved list, so the form starts over from what was saved. */}
          <PbiReposForm key={JSON.stringify(detail.repos)} adoId={adoId} repos={detail.repos} catalog={repoCatalog} action={actions.saveRepos} />
        </Panel>
        <WorkBranch detail={detail} action={actions.saveBranch} />
        <Panel title={<span id="skills">Skills</span>} aside={<small>for later agents</small>}>
          <PbiSkills adoId={adoId} skills={detail.pbi.skills} editedAt={detail.pbi.skillsEditedAt} catalog={skillCatalog} action={actions.saveSkills} />
        </Panel>
        <InternalChildren detail={detail} hrefs={hrefs} />
      </div>
    </div>
  );
}

// A research or test task's results name the task they answer; one span, so the panel's title row keeps it together.
function SetTitle({ set, hrefs }: { set: ResultSet; hrefs: PbiPageHrefs }) {
  return set.task ? <span>{set.title} · <HrefLink href={hrefs.task.task(set.task)}>{set.task.id}</HrefLink></span> : <span>{set.title}</span>;
}

function VersionCount({ set }: { set: ResultSet }) {
  return set.versions.length > 1 ? <small>{set.versions.length} versions</small> : null;
}

// The branch is stored on first use; a child item's base stays on the top of its parents.
function WorkBranch({ detail, action }: { detail: PbiDetail; action: PbiPageActions["saveBranch"] }) {
  const { pbi } = detail;
  const branch = pbi.workBranch ?? "";
  const base = pbi.workBaseBranch ?? "";

  return (
    <Panel title={<span id="branch">Work branch</span>} aside={<small>what planning and implementation push to</small>}>
      {branch === "" && <p className="muted">Not set: planning names it on first use.</p>}
      <PbiBranchForm key={`${branch}|${base}`} adoId={pbi.adoId} branch={branch} base={base} hasBase={pbi.parentId === null} action={action} />
      <p className="hint">Refused while a run works on the PBI or its implement task is open.</p>
    </Panel>
  );
}

// Child items created in PowerLoom, e.g. the bugs an agent reported (user, 2026-10-21: internal bugs belong with the
// agents' work, not on the Azure DevOps tab), in the side column; none, no panel.
function InternalChildren({ detail, hrefs }: { detail: PbiDetail; hrefs: PbiPageHrefs }) {
  const internal = detail.children.filter((child) => child.source !== "ado");

  if (internal.length === 0) {
    return null;
  }

  return <Panel title="Child items" aside={<small>reported in PowerLoom</small>}><ChildItemRows items={internal} hrefOf={hrefs.task.pbi} /></Panel>;
}

// Questions, human tasks, findings and agent tasks in one list; findings wait for your review without holding the
// agents. Vault drafts follow as a quiet line, or as rows while one is unmerged.
function QuestionsAndTasks({ detail, hrefs }: { detail: PbiDetail; hrefs: PbiPageHrefs }) {
  const { items } = detail;
  const listed = items.filter((item) => !isResultKind(item.kind));

  return (
    <Panel title="Questions and tasks" aside={<small>{listed.length} · {listed.filter((item) => ["open", "in-progress"].includes(item.status)).length} open</small>}>
      <ItemList items={listed} results={items.filter((item) => isResultKind(item.kind))} empty="None yet." hrefs={{ item: hrefs.task.task, execution: hrefs.task.execution }} />
      <Drafts detail={detail} hrefs={hrefs} />
    </Panel>
  );
}

function Drafts({ detail, hrefs }: { detail: PbiDetail; hrefs: PbiPageHrefs }) {
  if (detail.drafts.length === 0) {
    return null;
  }

  return (
    <div className="drafts">
      {detail.drafts.map((draft) => (
        <p key={draft.id} className={draft.status === "merged" ? "text-faint" : "text-warn"}>
          Vault draft <DraftName vault={detail.pbi.vault} draft={draft} hrefs={hrefs} /> · {draftState(draft)} · <HrefLink href={hrefs.task.run(draft.runId)}>RUN-{draft.runId}</HrefLink>
        </p>
      ))}
    </div>
  );
}

function DraftName({ vault, draft, hrefs }: { vault: string; draft: DraftRow; hrefs: PbiPageHrefs }) {
  // A merged draft is gone from draft/, so only unmerged ones get a link.
  const href = draft.filePath && draft.status !== "merged" ? hrefs.task.doc(vault, draft.filePath) : null;

  return href ? <a href={href}>{draft.name}</a> : <span>{draft.name}</span>;
}

function draftState(draft: DraftRow): string {
  return DRAFT_STATES[draft.status] ?? `rejected: ${draft.errors.join("; ")} (handed to you as a human task)`;
}

// Cost counts finished runs only: a run gets its usage record when it ends. The time counts every run, a running one to now. A running run pulses.
function Runs({ detail, agents, hrefs }: { detail: PbiDetail; agents: AgentColorSource[]; hrefs: PbiPageHrefs }) {
  const { usage } = detail;

  return (
    <Panel title="Runs" aside={<small title={agentTimeHint(usage)}>{formatDuration(usage.durationMs)} · {formatUsd(usage.costUsd, usage.accountingComplete)}</small>}>
      {detail.runs.length === 0 && <p className="empty">None yet.</p>}
      <div className="item-rows">
        {detail.runs.map((run) => (
          <div key={run.id} className="item-row">
            <span className={run.outcome === "running" ? "dot running" : run.outcome === "success" ? "dot ok" : "dot past-error"} />
            <HrefLink href={hrefs.task.run(run.id)} className="id">RUN-{run.id}</HrefLink>
            <span className="item-title">{agentLabelOf(agents, run.stage)}</span>
            <span className="item-state">{run.outcome === "running" ? "running" : <LocalTime date={run.startedAt} />}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}
