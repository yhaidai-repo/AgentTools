import Link from "next/link";
import { NoteLink } from "@/components/NoteLink";
import { Panel } from "@/components/Panel";
import { addedRuleRefs } from "@/lib/reviewRuleRefs";
import type { BetterReviewDetails } from "@/models/BetterReviewDetails";
import type { RuleRef } from "@/models/RuleRef";

// Better Review's last run beyond its summary, in the side column: the rules it added to the code rules notes and the
// ones it cites, and the research tasks it created (its mode is a fact in the header). Nothing for Code review's reviews
// (no details).
export function BetterReviewInfo({ details, vault, citedRules }: { details: object | null; vault: string; citedRules: RuleRef[] }) {
  const better = betterReviewOf(details);

  if (!better) {
    return null;
  }

  return (
    <>
      {better.rules.length > 0 && <RulesPanel details={better} vault={vault} />}
      {citedRules.length > 0 && <CitedRulesPanel rules={citedRules} vault={vault} />}
      {better.researchTaskIds.length > 0 && (
        <Panel title="Research asked">
          <div className="chip-list">{better.researchTaskIds.map((id) => <Link key={id} className="chip" href={`/tasks/${id}`}>{id}</Link>)}</div>
        </Panel>
      )}
    </>
  );
}

function RulesPanel({ details, vault }: { details: BetterReviewDetails; vault: string }) {
  const refs = new Map(addedRuleRefs(details).map((ref) => [ref.id, ref]));

  return (
    <Panel title="Code rules added" aside={<small>{details.rulesSaved ? "in the vault" : "not saved yet"}</small>}>
      {details.rules.map((rule, index) => (
        <div key={rule.id ?? index} className="review-rule">
          {rule.rule}
          <small>{rule.id ? <RuleLink rule={refs.get(rule.id)!} vault={vault} /> : "not saved"} · {rule.kind} · {rule.appliesTo} · {rule.source}</small>
        </div>
      ))}
      <p className="hint">{details.rulesSaved ? <>Edit or retire them in <code>{notesOf(details)}</code>.</> : <>The vault&apos;s notes couldn&apos;t be written, so they aren&apos;t in <code>{notesOf(details)}</code> yet.</>}</p>
    </Panel>
  );
}

function CitedRulesPanel({ rules, vault }: { rules: RuleRef[]; vault: string }) {
  return (
    <Panel title="Code rules cited" aside={<small>{rules.length}</small>}>
      {rules.map((rule) => <div key={rule.id} className="review-rule"><RuleLink rule={rule} vault={vault} /></div>)}
    </Panel>
  );
}

// The rule's id opens its note; then its category and whether it is the repo's or global.
function RuleLink({ rule, vault }: { rule: RuleRef; vault: string }) {
  const where = [rule.category, rule.scope].filter(Boolean).join(" · ");

  return <>{rule.path ? <NoteLink vault={vault} path={rule.path} label={rule.id} /> : rule.id} · {where}</>;
}

// The notes the added rules went to: the repo's, and the vault's global one when a rule is global.
function notesOf(details: BetterReviewDetails): string {
  const isGlobal = details.rules.some((rule) => rule.scope === "global");

  return isGlobal && details.globalRulesPath ? `${details.rulesPath}, ${details.globalRulesPath}` : details.rulesPath;
}

export function betterReviewOf(details: object | null): BetterReviewDetails | null {
  return details !== null && (details as { agent?: string }).agent === "better-review" ? (details as BetterReviewDetails) : null;
}
