// The API's answer to adding rules: the note they went to and each rule's id, in the order sent; or why nothing was written.
export type AppendedCodeRulesAnswer = { ok: true; path: string; ids: string[] } | { ok: false; reason: string };
