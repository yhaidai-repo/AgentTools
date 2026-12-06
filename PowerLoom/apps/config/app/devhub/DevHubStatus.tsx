import type { components } from "@powerloom/client";
import { loadDevHubState, type DevHubState, type DevHubView } from "@powerloom/core";
import { LocalTime } from "@powerloom/ui";
import { powerloom } from "@/lib/powerloom";
import { DashboardButton } from "./DashboardButton";

type DevHubStack = components["schemas"]["DevHubStack"];

const DOTS: Record<DevHubState["kind"], string> = { running: "dot ok", "not-running": "dot warn", "not-installed": "dot" };
const WITH_DASHBOARD = ["starting", "ready"];

// Whether DevHub answers on this PC right now, asked of its /health: it says so and how to start it when it doesn't,
// instead of a form that looks fine over a DevHub that refuses connections. Under it, the vault's stacks that run.
export async function DevHubStatus({ vault, values }: { vault: string; values: DevHubView }) {
  const state = await loadDevHubState(values);
  const stacks = state.kind === "running" ? await runningStacks(vault) : [];

  return (
    <div className="panel settings-card devhub-state">
      <div role="status">
        <p><span className={DOTS[state.kind]} aria-hidden="true" /> <b>{state.headline}</b></p>
        {state.howToStart && <p className="hint">{state.howToStart}</p>}
      </div>
      {stacks.map((stack) => <StackLine key={stack.project} stack={stack} />)}
    </div>
  );
}

async function runningStacks(vault: string): Promise<DevHubStack[]> {
  const answer = await powerloom.GET("/api/vaults/{vault}/devhub/stacks", { params: { path: { vault } } });

  return (answer.data ?? []).filter((stack) => stack.phase !== "idle");
}

function StackLine({ stack }: { stack: DevHubStack }) {
  return (
    <div className="devhub-stack">
      <span>{stack.project}: {stack.phase}{stack.expiresAt && <> · stops by itself at <LocalTime date={stack.expiresAt} shows="clock" /></>}</span>
      {WITH_DASHBOARD.includes(stack.phase) && <DashboardButton project={stack.project} />}
    </div>
  );
}
