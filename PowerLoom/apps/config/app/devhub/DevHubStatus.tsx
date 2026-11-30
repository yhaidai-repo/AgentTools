import { loadDevHubState, type DevHubState, type DevHubView } from "@powerloom/core";

const DOTS: Record<DevHubState["kind"], string> = { running: "dot ok", "not-running": "dot warn", "not-installed": "dot" };

// Whether DevHub answers on this PC right now, asked of its /health: it says so and how to start it when it doesn't,
// instead of a form that looks fine over a DevHub that refuses connections.
export async function DevHubStatus({ values }: { values: DevHubView }) {
  const state = await loadDevHubState(values);

  return (
    <div className="panel settings-card devhub-state" role="status">
      <p><span className={DOTS[state.kind]} aria-hidden="true" /> <b>{state.headline}</b></p>
      {state.howToStart && <p className="hint">{state.howToStart}</p>}
    </div>
  );
}
