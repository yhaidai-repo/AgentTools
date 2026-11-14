// How long the text a person reads in a question or a finding may be (user decision 2026-11-14: questions and findings are
// short and templated). The create tools refuse text over these; the agent framework and the vault's POWERLOOM.md say the
// same numbers. Old items keep the text they were written with.
export const ITEM_TEXT_LIMITS = {
  question: 300,
  why: 300,
  option: 100,
  finding: 300,
  impact: 300,
  action: 300,
  evidenceEntries: 8,
  evidenceEntry: 200,
};
