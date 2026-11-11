"use client";

import { useActionState } from "react";
import type { AgentsGlobal } from "@agenttools/config";
import { DailyBudgetStatus, ExternalLink, ResultLine, SettingsHead, KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveGlobalAction } from "./agentActions";

// The daily budget of all agents together; each agent's own model, schedule and limits are on its config page.
export function GlobalAgentForm({ global, spentTodayUsd, estimatedRuns, agentsUrl }: { global: AgentsGlobal; spentTodayUsd: number; estimatedRuns: number; agentsUrl: string }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveGlobalAction, null);

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title="Daily budget" description={<>All agents together, API-price estimate. Each agent&apos;s own model, schedule and limits are on <ExternalLink href={agentsUrl}>Agents</ExternalLink>.</>} />
      <div className="settings-body field-grid">
        <label className="field"><span>Budget per day, $</span><input name="dailyBudgetUsd" type="number" step="0.5" min={0} defaultValue={global.dailyBudgetUsd} required /></label>
        <div className="field"><span>Spending</span><p className="field-value"><DailyBudgetStatus spentUsd={spentTodayUsd} limitUsd={global.dailyBudgetUsd} estimatedRuns={estimatedRuns} /></p></div>
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
