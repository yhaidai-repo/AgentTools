import type { MetroStation } from "@powerloom/core/src/models/MetroStation";
import type { PipelineStatus } from "@powerloom/core/src/models/PipelineStatus";
import { StationLine } from "../../StationLine";
import { formatHours } from "../../lib/format";
import type { Station } from "../../models/Station";

const PAUSES: Partial<Record<PipelineStatus, string>> = { "waiting-human": "waiting on you", stale: "stale", closed: "closed" };

interface PipelineMetroProps {
  stations: MetroStation[];
  status: PipelineStatus;
  /** An agent works on the PBI right now: the current station pulses faster. */
  running: boolean;
}

// The PBI's way through the pipeline as metro stations (user request 2026-10-18): passed stations glow, a skipped one
// is dashed, the current one rings; under each, how long the PBI stayed, or its runs when only a task of it ran. A pause (waiting on you, stale, closed) shows
// at the station where the PBI stopped.
export function PipelineMetro({ stations, status, running }: PipelineMetroProps) {
  const pause = PAUSES[status] ?? null;

  return <StationLine stations={stations.map((station) => toStation(station, pause))} running={running} />;
}

function toStation(station: MetroStation, pause: string | null): Station {
  return { key: station.key, name: station.name, state: station.state, detail: stationTime(station), note: station.state === "current" ? pause : null };
}

function stationTime(station: MetroStation): string {
  if (station.state === "skipped") {
    return "skipped";
  }

  if (station.hours !== null) {
    return formatHours(station.hours);
  }

  return station.runs > 0 ? runsText(station.runs) : "";
}

function runsText(runs: number): string {
  return runs === 1 ? "1 run" : `${runs} runs`;
}
