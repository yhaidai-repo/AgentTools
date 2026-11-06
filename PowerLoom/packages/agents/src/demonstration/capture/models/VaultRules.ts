// What a vault adds to the built-in rules of a sensitive type. Selectors find values by where they sit on the page:
// `valueSelectors` hide the text of what they match, `sectionSelectors` hide the text inside it except headings and labels,
// `wholeSelectors` hide the whole box.
export interface VaultRules {
  patterns: { source: string; flags: string }[];
  labels: string[];
  valueSelectors: string[];
  sectionSelectors: string[];
  wholeSelectors: string[];
}
