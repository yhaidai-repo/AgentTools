// The categories a code rules note starts with (user decision 2026-11-14); an agent may add one when none fits, with a
// reason in the note. A note's own categories are known to the writer too.
export const STARTER_CODE_RULE_CATEGORIES = [
  "Naming",
  "Layout and style",
  "Architecture and layering",
  "Data access",
  "Error handling",
  "Concurrency",
  "Security",
  "Performance",
  "Testing",
  "Messaging",
  "Database scripts",
  "Tooling and analyzers",
] as const;
