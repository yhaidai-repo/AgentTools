import type { CSSProperties } from "react";
import type { Station } from "./models/Station";

interface StationLineProps {
  stations: Station[];
  /** An agent works right now: the current stations pulse faster. */
  running?: boolean;
}

// Stations on a line (user request 2026-10-18): passed ones glow, a skipped one is dashed, a failed one is red, the
// current ones ring (several at once for parallel work). The glowing line runs up to the first current or failed station.
export function StationLine({ stations, running = false }: StationLineProps) {
  const reached = reachedIndex(stations);

  return (
    <div className={`metro${running ? " running" : ""}`} style={{ gridTemplateColumns: `repeat(${stations.length}, 1fr)`, "--stations": stations.length } as CSSProperties}>
      <span className="metro-track" />
      <span className="metro-done" style={{ width: `calc(100% / ${stations.length} * ${reached})` }} />
      {stations.map((station) => <StationView key={station.key} station={station} />)}
    </div>
  );
}

function StationView({ station }: { station: Station }) {
  return (
    <div className={`station ${station.state}${station.note && station.state === "current" ? " paused" : ""}`}>
      <span className="station-dot" />
      <span className="station-name">{station.name}</span>
      <span className="station-time">{station.detail}</span>
      {station.note && <span className="station-pause">{station.note}</span>}
    </div>
  );
}

// Where the line stops glowing: at the first current or failed station, else at the last passed one (a finished line).
function reachedIndex(stations: Station[]): number {
  const stopped = stations.findIndex((station) => station.state === "current" || station.state === "failed");

  return stopped >= 0 ? stopped : Math.max(stations.findLastIndex((station) => station.state === "passed"), 0);
}
