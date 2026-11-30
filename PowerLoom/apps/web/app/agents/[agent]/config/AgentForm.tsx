"use client";

import { useActionState, useState } from "react";
import type { BlockerKind, VaultReviewZone } from "@powerloom/core";
import type { AgentDefinition, CatalogModel } from "@agenttools/config";
import type { SkillCatalog } from "@agenttools/runtime/skills";
import { CronField } from "@/components/CronField";
import { DailyBudgetStatus } from "@/components/DailyBudgetStatus";
import { FormPicker } from "@/components/FormPicker";
import { SwitchField } from "@/components/SwitchField";
import type { ActionResult } from "@/models/ActionResult";
import type { SkillFolder } from "@/models/SkillFolder";
import type { SessionChoice } from "@/models/SessionChoice";
import type { CustomActionVault } from "@/models/CustomActionVault";
import { CustomActionsSection } from "./CustomActionsSection";
import type { TaskTypeChoices } from "@/models/TaskTypeChoices";
import { createAgentServerAction, saveAgentAction } from "../../configActions";
import { IdentitySection } from "./IdentitySection";
import { NewSkillFields } from "./NewSkillFields";
import { OptionsFields } from "./OptionsFields";
import { PipelineFields } from "./PipelineFields";
import { DeleteAgentButton } from "./DeleteAgentButton";
import { PromptField, type PromptVersion } from "./PromptField";
import type { PromptFile } from "@/models/PromptFile";
import { SkillsField } from "./SkillsField";
import { ShippedNoteLine } from "./ShippedNoteLine";
import { KeptForm } from "@/components/KeptForm";

const EFFORTS = ["", "low", "medium", "high", "xhigh", "max"];

interface AgentFormProps {
  agent: AgentDefinition;
  catalog: CatalogModel[];
  skills: SkillCatalog;
  skillFolders: SkillFolder[];
  blockerKinds: BlockerKind[];
  taskTypes: TaskTypeChoices;
  /** The agents it could be allowed to start (every other agent); none on the New agent page. */
  startable?: SessionChoice[];
  /** This agent's finished runs today, what its daily budget counts. */
  spentTodayUsd: number;
  estimatedRuns: number;
  /** Created in the UI, so it may be deleted; decided on the server (the config package's entry point needs node:fs). */
  removable: boolean;
  /** The prompt file shipped with the code, when the agent has one. */
  promptFile: PromptFile | null;
  /** The stored prompt's earlier versions, newest first. */
  promptVersions: PromptVersion[];
  /** The New agent page: the same form on the template's defaults, with an id to type and Create instead of Save. */
  isNew?: boolean;
  /** The vaults' user actions with this agent's grants; none on the New agent page, which creates no grant. */
  customActions?: CustomActionVault[];
  /** The zone the vault review's schedule is read in while its Config names none: the vaults' Work hours zone. */
  reviewZone?: VaultReviewZone;
}

// Generic: renders any agent definition (its declared options included), so new agents need no UI changes. Laid out
// like New PBI (user decision 2026-10-18): who it is, how it runs, its limits and access on the left; its place in the
// pipeline, prompt, skills and options on the right; Save in a bar that stays on screen. The New agent page is the same
// form on the template's defaults (user decision 2026-10-24).
export function AgentForm({ agent, catalog, skills, skillFolders, blockerKinds, taskTypes, startable = [], spentTodayUsd, estimatedRuns, removable, promptFile, promptVersions, isNew = false, customActions, reviewZone }: AgentFormProps) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(isNew ? createAgentServerAction : saveAgentAction, null);

  return (
    <KeptForm action={action} className="new-pbi agent-form">
      <div className="config-columns">
        <div>
          <IdentitySection agent={agent} isNew={isNew} />
          <RunSection agent={agent} catalog={catalog} reviewZone={reviewZone} />
          <LimitsSection agent={agent} spentTodayUsd={spentTodayUsd} estimatedRuns={estimatedRuns} />
          <AccessSection agent={agent} />
          {customActions && <CustomActionsSection vaults={customActions} />}
        </div>
        <div>
          <ShippedNoteLine note={agent.shipped?.note} />
          <PipelineFields agent={agent} blockerKinds={blockerKinds} taskTypes={taskTypes} startable={startable} />
          <PromptField stored={agent.prompt ?? ""} storedVersion={agent.promptVersion ?? 0} file={promptFile} versions={promptVersions} hint={<><code>{"{{framework}}"}</code> pulls in the <a href="/settings?tab=agents">shared framework</a>; the run&apos;s vault adds its <code>ENVIRONMENT.md</code> rules.</>} />
          <SkillsField agentId={agent.id} selected={agent.skills} catalog={skills} folders={skillFolders} />
          <NewSkillFields suggestedName={isNew ? "" : `${agent.id}-checklist`} />
          <OptionsFields agent={agent} />
        </div>
      </div>
      <div className="form-footer">
        <span className="form-footer-note">{result ? <span className={result.ok ? "text-ok" : "text-error"}>{result.message}</span> : isNew ? "Created with these settings; change them here later" : "Changes apply to the next run"}</span>
        {removable && <DeleteAgentButton agentId={agent.id} label={agent.label} />}
        <button type="submit" disabled={isSaving}>{isNew ? (isSaving ? "Creating…" : "Create") : (isSaving ? "Saving…" : "Save")}</button>
      </div>
    </KeptForm>
  );
}

const VAULT_REVIEW_AGENT = "vault-review";

// The vault review runs daily at 21:00 your time (user decision 2026-11-30): each vault's task is made at 21:00 in the vault's Work hours
// time zone and this agent takes the tasks up at 21:15, in the zone the vaults share or the first vault's when they differ.
function zoneHint(agent: AgentDefinition, defaultZone: string | null, reviewZone: VaultReviewZone | undefined): string {
  if (agent.id !== VAULT_REVIEW_AGENT) {
    return "IANA name such as Asia/Bangkok; empty = UTC";
  }

  const differ = reviewZone?.vaultsDiffer ? ` The vaults have different Work hours time zones; the first vault's (${defaultZone}) is used.` : "";

  return `daily at 21:00 your time: the tasks are made at 21:00 in each vault's Work hours time zone and picked up at 21:15 in ${defaultZone ?? "UTC"}; empty = the vaults' zone.${differ}`;
}

// On or off, when it runs (the cron also in words), which model and how hard it thinks.
export function RunSection({ agent, catalog, reviewZone }: { agent: AgentDefinition; catalog: CatalogModel[]; reviewZone?: VaultReviewZone }) {
  const [effort, setEffort] = useState(agent.model.effort ?? "");
  const [zone, setZone] = useState(agent.scheduleTimeZone ?? "");
  const defaultZone = agent.id === VAULT_REVIEW_AGENT ? reviewZone?.timeZone ?? null : null;

  return (
    <section className="panel config-section">
      <h3>Run</h3>
      <SwitchField name="enabled" label="Enabled" hint="off = it takes no task and its schedule doesn't fire" defaultChecked={agent.enabled} />
      <CronField label="Schedule" name="schedule" value={agent.schedule ?? ""} hint="cron; empty = on demand only" required={false} timeZone={zone.trim() || defaultZone} />
      <label className="field">
        <span>Time zone<small>{zoneHint(agent, defaultZone, reviewZone)}</small></span>
        <input name="scheduleTimeZone" value={zone} onChange={(event) => setZone(event.target.value)} placeholder={defaultZone ?? "UTC"} />
      </label>
      <div className="field">
        <span>Model<small>the provider follows the model</small></span>
        <FormPicker name="model" label="Model" value={agent.model.model} options={modelChoices(catalog, agent).map((entry) => ({ value: entry.model, label: entry.label, note: `${entry.provider} · ${entry.model}` }))} />
      </div>
      <div className="field">
        <span>Effort</span>
        <input type="hidden" name="effort" value={effort} />
        <div className="pill-switch">
          {EFFORTS.map((level) => <button key={level} type="button" className={level === effort ? "on" : undefined} onClick={() => setEffort(level)}>{level || "default"}</button>)}
        </div>
      </div>
    </section>
  );
}

export function LimitsSection({ agent, spentTodayUsd, estimatedRuns }: { agent: AgentDefinition; spentTodayUsd: number; estimatedRuns: number }) {
  return (
    <section className="panel config-section">
      <h3>Limits and budget <small>API-price estimate</small></h3>
      <div className="field-grid">
        <label className="field"><span>Max turns</span><input name="maxTurns" type="number" min={1} defaultValue={agent.limits.maxTurns} required /></label>
        <label className="field"><span>Timeout, minutes</span><input name="timeoutMinutes" type="number" min={1} defaultValue={agent.limits.timeoutMinutes} required /></label>
        <label className="field"><span>Budget per run, $</span><input name="perRunUsd" type="number" step="0.1" min={0} defaultValue={agent.budgets.perRunUsd} required /></label>
        <label className="field"><span>Budget per day, $</span><input name="dailyUsd" type="number" step="0.5" min={0} defaultValue={agent.budgets.dailyUsd} required /></label>
      </div>
      <DailyBudgetStatus spentUsd={spentTodayUsd} limitUsd={agent.budgets.dailyUsd} estimatedRuns={estimatedRuns} />
    </section>
  );
}

// What the agent may read or run: one switch each, its description as the hint (user decision 2026-10-18).
export function AccessSection({ agent }: { agent: AgentDefinition }) {
  const specs = agent.integrationSpecs ?? [];
  const owned = specs.filter((spec) => spec.owner === agent.id);

  return (
    <section className="panel config-section">
      <h3>Access <small>what it may read or run</small></h3>
      <SwitchField name="webAccess" label="Web" hint="search and fetch" defaultChecked={agent.capabilities.webAccess} />
      {specs.filter((spec) => spec.owner === undefined).map((spec) => <SwitchField key={spec.key} name={`integration:${spec.key}`} label={spec.label} hint={spec.description} defaultChecked={agent.capabilities.integrations?.[spec.key] === true} />)}
      {owned.length > 0 && <OwnedTools specs={owned} />}
    </section>
  );
}

// The agent's own output tools (user decisions 2026-10-28 and 2026-11-12): always on, so a plain list, not switches,
// and never posted.
function OwnedTools({ specs }: { specs: AgentDefinition["integrationSpecs"] }) {
  return (
    <div className="owned-tools">
      <h4>Actions (always on)</h4>
      <ul>
        {specs.map((spec) => <li key={spec.key} title={spec.description}>{spec.label}</li>)}
      </ul>
    </div>
  );
}

// The catalog's models, plus the configured one when the catalog doesn't list it (so saving never changes it silently).
function modelChoices(catalog: CatalogModel[], agent: AgentDefinition): CatalogModel[] {
  const isListed = catalog.some((entry) => entry.model === agent.model.model);

  return isListed ? catalog : [...catalog, { provider: agent.model.provider, model: agent.model.model, label: "Configured" }];
}
