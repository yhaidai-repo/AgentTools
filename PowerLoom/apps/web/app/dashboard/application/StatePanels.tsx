import type { ReactNode } from "react";
import { Panel } from "@/components/Panel";
import { StatusRow } from "@/components/StatusRow";
import { TimeAgo } from "@/components/TimeAgo";
import { outsideWithDevHub } from "@/lib/outsideWithDevHub";
import type { StateLevel, SystemStatus } from "@/lib/systemStatus";
import { toneOfState } from "@/lib/tone";
import type { ObservabilityState } from "@/models/ObservabilityState";
import type { Tone } from "@/models/Tone";
import type { VaultDevHub } from "@/models/VaultDevHub";
import { outsideLabel } from "./outsideLabel";
import { hasAdoOn, outsideShown } from "./outsideShown";

type VaultStatus = SystemStatus["vaults"][number];

// Every task the runner runs, and its slots when it has more than one: "running AT-1, AT-2 (2 of 3 slots)".
function runnerRuns(runner: SystemStatus["runner"]): string {
  const slots = runner.maxParallelRuns !== null && runner.maxParallelRuns > 1 ? ` (${runner.runningTasks.length} of ${runner.maxParallelRuns} slots)` : "";

  return runner.runningTasks.length > 0 ? `running ${runner.runningTasks.join(", ")}${slots}` : `idle${slots}`;
}

interface StatePanelsProps {
  status: SystemStatus;
  vault: string;
  /** Whether the local telemetry viewer answers. */
  observability: ObservabilityState;
  /** Whether the vault's DevHub answers, and whether the vault uses it. */
  devHub: VaultDevHub;
}

// The state of each part, one panel per kind: PowerLoom's services, its messaging, and the selected vault's
// integrations (user decision 2026-10-18: no other vault's rows). The vault's last cleanup is on its settings card in
// Configuration (user, 2026-11-28).
export function StatePanels({ status, vault, observability, devHub }: StatePanelsProps) {
  const vaultStatus = status.vaults.find((entry) => entry.name === vault) ?? null;

  return (
    <div className="grid three">
      <ServicesPanel status={status} observability={observability} />
      <MessagingPanel messaging={status.messaging} />
      <IntegrationsPanel status={status} vault={vaultStatus} devHub={devHub} />
    </div>
  );
}

function ServicesPanel({ status, observability }: { status: SystemStatus; observability: ObservabilityState }) {
  const runner = status.runner;

  return (
    <Panel title="Services" tone={worstProblem([status.database.state, status.ticker.state, runner.state])}>
      <StatusRow name="Postgres" value={status.database.detail} tone={toneOfState(status.database.state)} />
      <StatusRow name="Schedule ticker" value={status.ticker.lastTickAt ? <TimeAgo date={status.ticker.lastTickAt} /> : "no tick yet"} tone={toneOfState(status.ticker.state)} />
      <StatusRow name="agent-runner" value={runner.reachable ? runnerRuns(runner) : runner.detail ?? "unreachable"} tone={toneOfState(runner.state)} />
      <StatusRow name="Aspire Dashboard" value={observability} tone={OBSERVABILITY_TONES[observability]} />
    </Panel>
  );
}

const OBSERVABILITY_TONES: Record<ObservabilityState, Tone> = { off: "plain", answers: "good", "no answer": "warn" };

function MessagingPanel({ messaging }: { messaging: SystemStatus["messaging"] }) {
  const deadTone: Tone = messaging.deadLetters > 0 ? "warn" : "good";

  return (
    <Panel title="Messaging" tone={deadTone === "warn" ? "warn" : "plain"}>
      <StatusRow name="Waiting" value={String(messaging.incoming)} tone="good" />
      <StatusRow name="Scheduled" value={String(messaging.scheduled)} tone="good" />
      <StatusRow name="Dead letters" value={`${messaging.deadLetters} · ${messaging.deadLettersLast24h} in 24 h`} tone={deadTone} />
    </Panel>
  );
}

// The vault's Azure DevOps sync, mail sync, Confluence, then the outside systems the agents read, each once.
function IntegrationsPanel({ status, vault, devHub }: { status: SystemStatus; vault: VaultStatus | null; devHub: VaultDevHub }) {
  const outside = outsideShown(outsideWithDevHub(status.outside, devHub), hasAdoOn(vault));
  const outsideTones = outside.map((entry) => toneOfState(entry.state));
  const hint = devHubHint(outside, devHub);

  return (
    <Panel title="Integrations" aside={<small>this vault</small>} tone={worstProblemTone(outsideTones)}>
      <AdoRows vault={vault} />
      <MailRow vault={vault} />
      <StatusRow name="Confluence" value={status.confluenceConfigured ? "configured" : "off"} tone={status.confluenceConfigured ? "good" : "plain"} />
      {outside.length > 0 && <p className="panel-subhead">Agents read</p>}
      {outside.map((entry) => (
        <StatusRow key={`${entry.component}-${entry.tool}`} name={outsideLabel(entry.component)} value={readValue(entry.detail)} tone={toneOfState(entry.state)} />
      ))}
      {hint && <p className="hint">{hint}</p>}
    </Panel>
  );
}

// How to start DevHub is said only while its row says it is down.
function devHubHint(outside: SystemStatus["outside"], devHub: VaultDevHub): string | null {
  const isShownDown = outside.some((entry) => entry.component === "devhub" && entry.state === "degraded");

  return isShownDown ? devHub.state.howToStart : null;
}

// "last read 2026-10-16 12:19:13Z" reads as "read 2d ago"; any other detail stays as PowerLoom says it.
function readValue(detail: string): ReactNode {
  const match = /^last read (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})Z$/.exec(detail);

  return match ? <>read <TimeAgo date={`${match[1]}T${match[2]}Z`} /></> : detail;
}

// A vault without the integration shows nothing of it; Configuration is where it is connected.
function AdoRows({ vault }: { vault: VaultStatus | null }) {
  if (!vault || !hasAdoOn(vault)) {
    return null;
  }

  return (
    <>
      <StatusRow name="PBI sync" value={<TimeAgo date={vault.lastPbiSyncAt} />} tone="good" />
      <StatusRow name="PR check" value={<TimeAgo date={vault.lastPullRequestSyncAt} />} tone="good" />
    </>
  );
}

// When the mail sync last looked at the connected mailboxes: needs no Azure DevOps, and is gone again once the last mailbox is.
function MailRow({ vault }: { vault: VaultStatus | null }) {
  return vault?.importConfigured ? <StatusRow name="Mail sync" value={<TimeAgo date={vault.importCheckedAt} />} tone="good" /> : null;
}

// A panel breathes only for a problem; healthy panels stay plain.
function worstProblem(states: StateLevel[]): Tone {
  return worstProblemTone(states.map(toneOfState));
}

function worstProblemTone(tones: Tone[]): Tone {
  if (tones.includes("error")) {
    return "error";
  }

  return tones.includes("warn") ? "warn" : "plain";
}
