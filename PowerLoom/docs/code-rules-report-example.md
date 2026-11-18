# Code rules check report: example

A report in the format of `templates/vault/code-rules/_report-template.md` (installed in every vault as `code-rules/_report-template.md`). It is a real check, made with a script, of the files one change touched, against a scratch vault seeded with typical global and repo rules. The rule notes were written for this example; none comes from a real vault. A reader can follow it without opening the rule notes.

## Header
- **Checked:** the branch of the change, from its base commit `e20d3c86` to the working tree on top of `4bdcc11e` (the change's own uncommitted edits included). 51 code files changed (25 C#, 26 TypeScript); generated files, the API schema and Markdown were left out. The whole of each file was read, not only the changed lines, so a hit says whether the line is **New** (written by the change) or **Existing**.
- **Rules:** the global note (7 active rules) and the note of the repo `Backend` (1 active rule).
- **How:** one throwaway script (a few regular expressions over the files). Triage by hand: each hit was looked at before it was put in a section.
- **Not checked:** the rules a script cannot judge (one purpose per method, names that make comments unnecessary, a file that mixes several responsibilities). Tests were checked for layout rules only; the file-size rule exempts them.

## Summary
| Rule | Production code | Tests | Existing code |
|---|---|---|---|
| `GR-007 Braces on every branch, and JavaScript always has them` | 0 | 0 | 2 |
| **Total** | **0** | **0** | **2** |

No rule has a finding in the code the change wrote. Three other rules had hits that were either allowed or false alarms (below); the rest had none.

## Findings, by rule

### GR-007 Braces on every branch, and JavaScript always has them
Every branch of an `if` has braces; in TypeScript a one-line `if` with no braces is not allowed.

- `packages/core/src/commands/codeRulesCommands.test.ts:68`: an `if` with its body on the same line and no braces. **Fix:** put the body in braces on its own lines. **Existing** code.
- `packages/core/src/commands/codeRulesCommands.test.ts:69`: the `else` of the same chain has no braces either. **Fix:** same, so the whole chain has braces. **Existing** code.

Both lines are in the test helper that restores an environment variable. They were not touched by the change, so they are reported and left as they are.

## Allowed exceptions

### GR-004 A blank line before return
49 `return` lines have no blank line above them. All are allowed: the rule says a `return` that is the single body line of an `if` needs none. Each sits under an `if (...)` that has no braces, as the rule allows for a lone one-line body. 40 are in code the change wrote (for example `src/PowerLoom.Core/Features/Docs/CodeRules/CodeRuleChecks.cs:18`, `src/PowerLoom.Core/Features/Docs/CodeRules/CodeRuleEditor.cs:19`, `src/PowerLoom.Core/Features/Docs/CodeRules/CodeRules.cs:31`) and 9 in code that was already there (for example `src/PowerLoom.Core/Features/Docs/CodeRules/CodeRuleNotes.cs:50`). The script cannot tell a lone `if` body from other code, so the 49 were told apart by looking at the line above.

## Likely false alarms

### GR-005 A blank line after the declarations
- `src/PowerLoom.Core/Features/Docs/CodeRules/CodeRuleEditor.cs:128`: the script saw a declaration followed by another statement. The next line is a declaration too; the script did not recognise it because it holds a `;` inside a character literal. Not a violation.
- `tests/PowerLoom.Api.Tests/PowerLoomHost.cs:175`: same pattern, the next line is `await using var …`, which is also a declaration. Not a violation.

### GR-006 At most one level of loop or condition in a method
- `packages/client/src/createPowerLoomPort.ts:31`, `:43`, `:70`, `:99` and `:147`: the script counts indentation, and these `if` and `try` lines sit in methods of an object literal, one level deeper than a plain function. Each is the first level inside its method. Not a violation. The script cannot see the real nesting; this rule needs a reader or an analyzer.

## Decisions needed
- **Fix the two unbraced lines in the existing test helper (`GR-007`)?** Options: leave them (default; they are old code and the change did not touch them), or fix them in this change. Fixing is two small edits and cannot change behaviour.
- **Add an analyzer for `GR-006 At most one level of loop or condition in a method`?** The script's guess was wrong on all 5 hits, so this rule is only checked by reading for now. Default: keep reading by hand.
