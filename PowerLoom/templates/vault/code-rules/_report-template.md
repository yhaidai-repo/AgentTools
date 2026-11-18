<!-- PowerLoom owns this file: every PowerLoom start rewrites it. Don't edit it here; change `templates/vault/code-rules/_report-template.md` in PowerLoom's repo. -->
# Code rules check report: template

The format of a report that checks code against this vault's code rules (the notes next to this one: `global.md` and one note per repo). Use it for every such report, by hand or by an agent, so reports read the same and a reader never has to open the rule notes to follow one. Copy the layout below and fill it in; leave out a section only when it has nothing to say, and say so in one line.

Writing rules:
- Plain words, short lines. Say what is wrong and what to do, not only which rule it is.
- Never write a rule id alone: always the id and its title, as in `<ID> <title of the rule>`. The title is the rule's heading in its note.
- A finding is a hit you checked and believe is real. A hit you think is a false alarm, or that a rule allows, goes in its own section, not among the findings.
- Existing code (code the change did not write) is reported, not fixed, unless the rules say to fix it.
- Name no project, repo or product that the reader does not already see in the report's header.

## Layout

### Header
- **Checked:** the branch or worktree, the commit, and the files: only the changed ones, or the whole code.
- **Rules:** the notes used, the global note and the repo's (and how many active rules each held).
- **How:** a script, an analyzer, reading by hand, or a mix; name the tool or the search.
- **Not checked:** what was left out, and why (a rule no search could check, a folder skipped).

### Summary
A table at the top, one row for each rule that has at least one hit:

| Rule | Production code | Tests | Existing code |
|---|---|---|---|
| `<ID> <title>` | count | count | count |

The first two columns count findings in code the change wrote; the last counts findings in code that was already there. Add a last row with the totals. A rule with no finding is left out; say so in one line when no rule has one.

### Findings, by rule
One group for each rule in the summary. The group starts with the rule's id and title, and one line of what the rule asks if the title alone is not enough. Then one line for each finding:

- `path/to/file:line`: what is wrong, in words. **Fix:** what to change. **New** or **Existing** code.

Group the findings of one file under the same rule when they have the same fix, and say how many.

### Fixed
Only for findings the report's author fixed, and only when the fix is not obvious: the code before, the code after, the rule it follows. A fix that is plainly what the finding says needs no entry; mark the finding as fixed instead.

### Allowed exceptions
Hits that look like a violation but are not, each with the reason the rule allows it (the rule's own exception, or a documented decision).

### Likely false alarms
Hits of the check itself that are probably wrong, and why (a search that matches comments or generated code, a name that only looks like the pattern).

### Decisions needed
What only the user can settle, one question for each: the choice, the options, and what the report would do by default.
