import { FACT_PROPOSAL_KINDS, type FactProposalKind } from "../factProposalKinds";

const REJECT = "Reject";
const FACT_KEY = "fact";

const REGISTER_SUFFIX_BY_BUTTON: Record<string, string> = {
  "Add as fact": "facts",
  Accept: "facts",
  "Add as known issue": "known-issues",
  "Add as open question": "open-questions",
};

const WRITTEN_BUTTON_LINE = /^(Add as fact|Add as known issue|Add as open question|Accept) adds it to \S+\.$/;
const REJECT_LINE = "Reject writes nothing.";

export interface FactProposalView {
  project: string;
  kind: FactProposalKind;
  /** The register buttons, the recommended one first, without Reject. */
  registers: string[];
  recommended: string | null;
}

/** The parts of a fact proposal's data the form draws; null when the data is no fact proposal. */
export function factProposalOf(data: unknown): FactProposalView | null {
  const fact = factOf(data);

  if (!fact) {
    return null;
  }

  const { options, recommended } = data as { options?: unknown; recommended?: unknown };
  const buttons = Array.isArray(options) ? options.filter((option): option is string => typeof option === "string") : [];

  return {
    project: fact.project,
    kind: kindOf(fact.kind),
    registers: buttons.filter((button) => button !== REJECT),
    recommended: typeof recommended === "string" ? recommended : null,
  };
}

/** The register file a button adds to (`<project>/<project>-facts.md`), or null for Reject and a button that is no register. */
export function registerPathOf(project: string, button: string): string | null {
  const suffix = REGISTER_SUFFIX_BY_BUTTON[button];

  return suffix ? `${project}/${project}-${suffix}.md` : null;
}

/** The body of a proposal made before the buttons stopped being repeated in it: without those per-button lines. */
export function cleanedProposalBody(body: string | null): string {
  const lines = (body ?? "").split(/\r?\n/).filter((line) => !WRITTEN_BUTTON_LINE.test(line) && line !== REJECT_LINE);

  return lines.join("\n").trim();
}

function factOf(data: unknown): { project: string; kind?: unknown } | null {
  const fact = typeof data === "object" && data !== null ? (data as Record<string, unknown>)[FACT_KEY] : null;

  if (typeof fact !== "object" || fact === null || typeof (fact as { project?: unknown }).project !== "string") {
    return null;
  }

  return fact as { project: string; kind?: unknown };
}

function kindOf(kind: unknown): FactProposalKind {
  return FACT_PROPOSAL_KINDS.find((known) => known === kind) ?? "fact";
}
