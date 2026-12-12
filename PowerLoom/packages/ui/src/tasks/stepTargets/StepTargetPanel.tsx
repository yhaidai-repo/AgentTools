"use client";

import type { PbiBranchTargetView } from "@powerloom/core/src/models/PbiBranchTargetView";
import type { PbiRepoEntry } from "@powerloom/core/src/models/PbiRepoEntry";
import type { PbiReposTargetView } from "@powerloom/core/src/models/PbiReposTargetView";
import type { PbiSkillsTargetView } from "@powerloom/core/src/models/PbiSkillsTargetView";
import type { ReactNode } from "react";
import { HrefLink } from "../../components/HrefLink";
import type { FormAction } from "../../models/FormAction";
import type { StepTargetActions } from "../../models/StepTargetActions";
import type { StepTargetCard } from "../../models/StepTargetCard";
import { PbiBranchForm } from "../../pbi/page/PbiBranchForm";
import { PbiReposForm } from "../../pbi/page/PbiReposForm";
import { PbiSkillsForm } from "../../pbi/page/PbiSkillsForm";
import { AgentBudgetForm } from "./AgentBudgetForm";
import { AgentOptionForm } from "./AgentOptionForm";

interface StepTargetPanelProps {
  itemId: string;
  cards: (StepTargetCard | null)[];
  actions: StepTargetActions;
  /** Told with the step's index and the save's message each time a control was saved. */
  onSaved: (stepIndex: number, message: string) => void;
}

// The controls of a person's task whose steps change PowerLoom: one card per targeted step, its form starting from the
// values the step proposes, and the page that changes the same thing. The cards sit outside the close form (no nested forms).
export function StepTargetPanel({ itemId, cards, actions, onSaved }: StepTargetPanelProps) {
  return (
    <div className="step-targets">
      {cards.map((card) => card && <TargetCard key={card.view.stepIndex} card={card} itemId={itemId} actions={actions} onSaved={onSaved} />)}
    </div>
  );
}

function TargetCard({ card, itemId, actions, onSaved }: { card: StepTargetCard; itemId: string; actions: StepTargetActions; onSaved: StepTargetPanelProps["onSaved"] }) {
  const { view, link } = card;
  const isLinkOnly = view.setting === "page" || view.setting === "unavailable";

  return (
    <div className="step-card">
      <span className="step-number">{view.stepIndex + 1}</span>
      <div className="step-body">
        <strong>{card.title}</strong>
        {view.setting === "unavailable" && <p className="result-error">{view.reason}</p>}
        <Control card={card} itemId={itemId} actions={actions} onSaved={(message) => onSaved(view.stepIndex, message)} />
        <p className="muted"><HrefLink href={link.href}>{isLinkOnly ? `Open ${link.label}` : `or open it in ${link.label}`}</HrefLink></p>
      </div>
    </div>
  );
}

interface ControlProps {
  card: StepTargetCard;
  itemId: string;
  actions: StepTargetActions;
  onSaved: (message: string) => void;
}

function Control({ card, itemId, actions, onSaved }: ControlProps) {
  const { view } = card;
  const extraFields = <><input type="hidden" name="itemId" value={itemId} /><input type="hidden" name="stepIndex" value={view.stepIndex} /></>;

  switch (view.setting) {
    case "pbi.repos":
      return <ReposControl view={view} action={actions.saveRepos} extraFields={extraFields} onSaved={onSaved} />;
    case "pbi.skills":
      return <SkillsControl view={view} action={actions.saveSkills} extraFields={extraFields} onSaved={onSaved} />;
    case "pbi.branch":
      return <BranchControl view={view} action={actions.saveBranch} extraFields={extraFields} onSaved={onSaved} />;
    case "agent.option":
      return <AgentOptionForm view={view} itemId={itemId} action={actions.saveAgentOption} onSaved={onSaved} />;
    case "agent.budget":
      return <AgentBudgetForm view={view} itemId={itemId} action={actions.saveAgentBudget} onSaved={onSaved} />;
    default:
      return null;
  }
}

interface PbiControlProps<V> {
  view: V;
  action: FormAction;
  extraFields: ReactNode;
  onSaved: (message: string) => void;
}

function ReposControl({ view, action, extraFields, onSaved }: PbiControlProps<PbiReposTargetView>) {
  return (
    <>
      <p className="muted">Now: {view.current.map((entry) => entry.name).join(", ") || "no repos"}</p>
      <PbiReposForm adoId={view.adoId} repos={view.current} initial={reposOf(view)} catalog={view.catalog} action={action} extraFields={extraFields} onSaved={onSaved} />
    </>
  );
}

function SkillsControl({ view, action, extraFields, onSaved }: PbiControlProps<PbiSkillsTargetView>) {
  return (
    <>
      <p className="muted">Now: {view.current.map((skill) => skill.name).join(", ") || "no skills"}</p>
      <PbiSkillsForm adoId={view.adoId} skills={view.current} initial={view.proposed} catalog={view.catalog} action={action} extraFields={extraFields} onSaved={onSaved} />
    </>
  );
}

function BranchControl({ view, action, extraFields, onSaved }: PbiControlProps<PbiBranchTargetView>) {
  const { current, proposed } = view;

  return (
    <>
      <p className="muted">Now: {current.branch || "not set"}{current.base ? ` from ${current.base}` : ""}</p>
      <PbiBranchForm adoId={view.adoId} branch={proposed.branch} base={proposed.base} hasBase={!view.isChild} action={action} extraFields={extraFields} onSaved={onSaved} />
    </>
  );
}

// The proposed names as rows: a repo the PBI has keeps its entry, a new one starts as added.
function reposOf(view: PbiReposTargetView): PbiRepoEntry[] {
  return view.proposed.map((name) => view.current.find((entry) => entry.name === name) ?? { name, source: "added", questionId: null });
}
