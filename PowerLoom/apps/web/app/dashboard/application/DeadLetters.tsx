import { Panel } from "@/components/Panel";
import type { DeadLetter } from "@/lib/deadLetters";
import { DeadLetterGroupRow } from "./DeadLetterGroupRow";
import { groupDeadLetters, type DeadLetterKind } from "./deadLetterGroups";
import { DiscardAllDeadLettersButton } from "./DiscardAllDeadLettersButton";

const SHOWN = 10;

// Messages PowerLoom gave up on after its retries: errors outside a single run. They belong to the whole PowerLoom, not
// a vault. Letters of one kind show as one plain line with their count (the raw letters are behind Details); the latest kinds
// show, whatever their age; `total` is every dead letter PowerLoom holds (null while its status is unknown).
export function DeadLetters({ letters, total, kinds }: { letters: DeadLetter[] | null; total: number | null; kinds: DeadLetterKind[] }) {
  const groups = letters ? groupDeadLetters(letters, kinds) : null;

  return (
    <div id="dead-letters" className="gap-top">
      <Panel title={<span>Dead letters <small>gave up after the retries · Replay runs one again, Discard drops it</small></span>} aside={<DeadLettersAside letters={letters} total={total} kinds={groups?.length ?? 0} />}>
        {letters === null && <p className="text-error">Dead letters could not be loaded. Try again when PowerLoom answers.</p>}
        {letters?.length === 0 && <p className="quiet-line"><span className="dot ok" />No dead letters.</p>}
        {groups?.slice(0, SHOWN).map((group) => <DeadLetterGroupRow key={group.summary} group={group} />)}
      </Panel>
    </div>
  );
}

function DeadLettersAside({ letters, total, kinds }: { letters: DeadLetter[] | null; total: number | null; kinds: number }) {
  const count = total ?? letters?.length ?? null;

  return (
    <span className="toolbar">
      <small>{kinds > SHOWN ? `latest ${SHOWN} of ${kinds} kinds · ${count}` : count ?? "–"}</small>
      {count !== null && <DiscardAllDeadLettersButton total={count} />}
    </span>
  );
}
