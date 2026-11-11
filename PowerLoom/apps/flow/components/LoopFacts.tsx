import type { LoopFact } from "@/models/LoopFact";

// An execution's loops in its facts line: "round 2 of 3", and "loop limit reached" or "exited" once a loop ended (lib/loopFacts decides
// the words; the caller finds them once and shows a separator only when there are some).
export function LoopFacts({ facts }: { facts: readonly LoopFact[] }) {
  return (
    <>
      {facts.map((fact) => (
        <span key={fact.key} className="exec-loop" title={fact.title}>
          {fact.name !== null && <>{fact.name} loop </>}
          {fact.text}
          {fact.ended !== null && <> · <span className="ended">{fact.ended}</span></>}
        </span>
      ))}
    </>
  );
}
