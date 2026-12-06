import { Panel } from "@/components/Panel";
import { loadDeadLetters } from "@/lib/deadLetters";
import { loadApplicationPerformance } from "@/lib/applicationPerformance";
import { loadObservabilityState, telemetryDashboardUrl } from "@/lib/observability";
import { performanceServiceOf } from "@/lib/performanceServices";
import { loadVaultDevHubState } from "@/lib/vaultDevHubState";
import type { SystemStatus } from "@/lib/systemStatus";
import { DeadLetters } from "./DeadLetters";
import { HealthBand } from "./HealthBand";
import { TelemetryPanel } from "./TelemetryPanel";
import { PerformanceCharts } from "./PerformanceCharts";
import { StatePanels } from "./StatePanels";

interface ApplicationTabProps {
  status: SystemStatus | null;
  vault: string;
  range?: string;
  /** The service whose performance the charts show (KI-038); the API without one. */
  service?: string;
}

// PowerLoom's own health (user decision 2026-10-13: service health, not delivery; 2026-10-18: only what belongs to the
// application, and the selected vault's integrations): health, state, dead letters and the telemetry viewer.
export async function ApplicationTab({ status, vault, range, service }: ApplicationTabProps) {
  const [observability, performance, devHub] = await Promise.all([loadObservabilityState(), loadApplicationPerformance(performanceServiceOf(service)), loadVaultDevHubState(vault)]);
  const letters = status ? await loadDeadLetters() : null;

  return (
    <>
      {status ? <HealthBand status={status} /> : <Panel tone="error"><p className="text-error">PowerLoom doesn&apos;t answer: its status is unknown.</p></Panel>}
      {status && <div className="section-label">Status</div>}
      {status && <StatePanels status={status} vault={vault} observability={observability} devHub={devHub} />}
      <DeadLetters letters={letters} total={status?.messaging.deadLetters ?? null} kinds={status?.messaging.deadLetterKinds ?? []} />
      <PerformanceCharts history={performance} keep={{ tab: "application", range: range ?? "" }} />
      <div className="gap-top"><TelemetryPanel state={observability} url={telemetryDashboardUrl()} /></div>
    </>
  );
}
