import { Panel } from "@/components/Panel";
import type { DeadLetter } from "@/lib/deadLetters";
import { DeadLetterRow } from "./DeadLetterRow";
import { DiscardAllDeadLettersButton } from "./DiscardAllDeadLettersButton";

const SHOWN = 10;

// Messages PowerLoom gave up on after its retries: errors outside a single run. They belong to the whole PowerLoom, not
// a vault. The latest ones show, whatever their age; `total` is every dead letter PowerLoom holds (null while its status is unknown).
export function DeadLetters({ letters, total }: { letters: DeadLetter[] | null; total: number | null }) {
  return (
    <div id="dead-letters" className="gap-top">
      <Panel title={<span>Dead letters <small>gave up after the retries · Replay runs one again, Discard drops it</small></span>} aside={<DeadLettersAside letters={letters} total={total} />}>
        {letters === null && <p className="text-error">Dead letters could not be loaded. Try again when PowerLoom answers.</p>}
        {letters?.length === 0 && <p className="quiet-line"><span className="dot ok" />No dead letters.</p>}
        {letters?.slice(0, SHOWN).map((letter) => <DeadLetterRow key={letter.id} letter={letter} />)}
      </Panel>
    </div>
  );
}

function DeadLettersAside({ letters, total }: { letters: DeadLetter[] | null; total: number | null }) {
  const count = total ?? letters?.length ?? null;

  return (
    <span className="toolbar">
      <small>{count !== null && count > SHOWN ? `latest ${SHOWN} of ${count}` : count ?? "–"}</small>
      {count !== null && <DiscardAllDeadLettersButton total={count} />}
    </span>
  );
}
