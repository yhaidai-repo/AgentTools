import { StatTile } from "@/components/StatTile";
import type { SystemStatus } from "@/lib/systemStatus";

export function DeadLetterTile({ messaging }: { messaging: SystemStatus["messaging"] }) {
  const recent = messaging.deadLettersLast24h;
  const value = <>{recent}<span className="tile-value-unit">{messaging.deadLetters} in total</span></>;

  return <StatTile label={<a href="#dead-letters">Dead letters</a>} value={value} note={`in 24 h · ${messaging.incoming} waiting`} tone={recent > 0 ? "warn" : "plain"} />;
}
