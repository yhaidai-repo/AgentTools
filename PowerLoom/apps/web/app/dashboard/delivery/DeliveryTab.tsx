import { estimateCalibration, readCurrentSprintDates, readVaultIntegrations } from "@powerloom/core";
import { Panel } from "@/components/Panel";
import { getDb } from "@/lib/db";
import { loadAgentColors } from "@/lib/loadAgentColors";
import { loadCostliestPbis } from "@/lib/pbiCosts";
import { loadPbiEstimates } from "@/lib/pbiEstimates";
import { loadTimeInStatus } from "@/lib/pipelineFlow";
import { loadSprintBugs } from "@/lib/sprintBugs";
import { loadSprintAgentEstimate } from "@/lib/sprintAgentEstimate";
import { loadSprintDays, loadSprintSummaries, sprintName } from "@/lib/sprintProgress";
import { sprintRunWindow, sprintSpanLabel } from "@/lib/sprintSpan";
import { AccuracySection } from "./AccuracySection";
import { BugsSection } from "./BugsSection";
import { CostliestPbis } from "./CostliestPbis";
import { EstimateSection } from "./EstimateSection";
import { PipelineSection } from "./PipelineSection";
import { SprintPicker } from "./SprintPicker";
import { SprintSection } from "./SprintSection";

const MAX_ESTIMATES = 30;
const COSTLIEST_PBIS = 10;

// The vault's delivery (user decision 2026-10-18: the dashboard shows the selected vault): the chosen sprint from the
// daily snapshots, the bugs per sprint, the PBIs the agents spent the most on in the chosen sprint, the PBIs' estimates against the user's reported effort, how accurate the
// estimates were, and the pipeline's time in status.
export async function DeliveryTab({ vault, sprint }: { vault: string; sprint?: string }) {
  const hasAdo = (await readVaultIntegrations(getDb(), vault)).ado;
  const sprints = await loadSprintSummaries(vault);
  const chosen = sprints.find((summary) => summary.iterationPath === sprint) ?? sprints[0] ?? null;
  const current = await readCurrentSprintDates(getDb(), vault);
  const runWindow = chosen ? sprintRunWindow(chosen, current) : null;
  const [days, agentEstimate, bugs, costliest, estimates, calibration, dwell] = await Promise.all([
    chosen ? loadSprintDays(chosen.iterationPath, vault) : [],
    chosen ? loadSprintAgentEstimate(chosen.iterationPath, chosen.lastDay, vault) : { humanHours: null, agentHours: null },
    loadSprintBugs(vault),
    runWindow ? loadCostliestPbis(runWindow.from, COSTLIEST_PBIS, vault, runWindow.to) : [],
    loadPbiEstimates(MAX_ESTIMATES, vault),
    estimateCalibration(getDb(), vault),
    loadTimeInStatus(vault),
  ]);

  return (
    <>
      {chosen && <SprintPicker sprints={sprints} chosen={chosen} current={current} />}
      {chosen ? <SprintSection sprint={chosen} days={days} sprints={sprints} agentEstimate={agentEstimate} /> : hasAdo && <Panel><p className="empty">No sprint snapshots yet: the PBI sync takes one per day once the vault has a current sprint.</p></Panel>}
      <div className="section-label">Bugs</div>
      <BugsSection bugs={bugs} chosen={chosen?.iterationPath ?? null} hasAdo={hasAdo} />
      <div className="section-label">Most expensive PBIs{chosen && ` · ${sprintName(chosen.iterationPath)}`}</div>
      <CostliestPbis pbis={costliest} period={chosen ? sprintSpanLabel(chosen, current) : null} />
      <div className="section-label">Estimate vs effort</div>
      <EstimateSection estimates={estimates} hasAdo={hasAdo} />
      <div className="section-label">Estimate accuracy</div>
      <AccuracySection calibration={calibration} agents={await loadAgentColors()} />
      <div className="section-label">Pipeline: time in each status</div>
      <PipelineSection dwell={dwell} />
    </>
  );
}
