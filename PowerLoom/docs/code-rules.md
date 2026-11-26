# Code rules

The team's code rules live in the vault, next to its notes, in `code-rules/`. Better Review writes them from what a review learns, you edit them, and Better Review, planning and implementation read them before they review, plan or code. The review page shows the suggested replies with a copy button (`SuggestedReplies.tsx`), "Fix all in a task" (`FixAllButton.tsx`) and the rule links.

## Files and format
- `code-rules/<repo>.md` holds one repo's rules, ids `RV-nnn`. `code-rules/global.md` holds the rules for every repo of the vault, ids `GR-nnn` (global means global per vault). A repo named `global` keeps its rules in `code-rules/repo-global.md`.
- Each note has `## <Category>` sections with `### <ID> <instruction>` records under them. Starter categories: Naming, Layout and style, Architecture and layering, Data access, Error handling, Concurrency, Security, Performance, Testing, Messaging, Database scripts, Tooling and analyzers. An agent may add a category when none fits; the reason is written under its heading (`New category: …`). A record before any section reads as `General`.
- A record:

  ````markdown
  ### RV-007 Filter in the query, not in memory
  > **Active** · lesson · Created: 2026-11-14
  - Applies to: Repositories
  - Why: loads whole tables
  - Source: PR 6322, ADO thread 41 by Dana (RUN-12)
  - Quote: "filter in sql"

  **Example**

  Do:

  ```csharp
  db.Orders.Where(order => order.Open)
  ```

  Don't:

  ```csharp
  db.Orders.ToList().Where(order => order.Open)
  ```
  ````

  The status line is `Active`, then `decision` (a fix the person declined and the agent accepted) or `lesson` (a point another reviewer caught that the review missed). The **Example** with its Do (and optional Don't) block is optional; a longer fence is used when the code holds backticks.
- Retire a rule with `[RESOLVED]` in its heading (`### [RESOLVED] RV-007 …`) or a status other than Active (`> **Retired**`). Retired rules stay in the note and are never read as active; ids are never reused. Headings inside a fenced code block are not headings.
- **One rule, one place:** a rule that holds for every repo of the vault lives in `code-rules/global.md` and is never repeated in a repo's note. Before a repo rule is added, the global rules are read; a rule that holds for every repo goes to global. Every note's header says so (`CodeRuleRender.OneRuleOnePlace`, a line starting `**One rule, one place:**`).
- A person edits a note freely. Better Review appends at the end of a category's section (a new section at the end of the note for a new category), adds a source to a rule it learns again, and rewrites a note only when it must (re-reading right before the write and retrying when the note changed).

## Check reports
A report that checks code against the rules (a person's or an agent's) has one format: `templates/vault/code-rules/_report-template.md`, the single source. PowerLoom installs it as `code-rules/_report-template.md` in every vault (at add, and at every start it is rewritten when it differs: `VaultInitializer`, the owned folder files) and says in the file that PowerLoom owns it. The notes' header points to it (`CodeRuleRender.ReportPointer`, added once to old notes by `CodeRuleHeaderMigration`, which never treats `_`-prefixed files as notes), and so do the Better Review prompt and the `codeRules_check` description. A finished example is `docs/code-rules-report-example.md`.

## Migration
The same hosted service also runs `CodeRuleHeaderMigration`: every code rules note that lacks the header line `**One rule, one place:**` gets it once, before its first section or record; a note that has it is left as it is, so a later start changes nothing, and the note's line endings stay. A note another process holds is skipped until the next start.

At every start PowerLoom's API moves each vault's `review-rules/<repo>.md` to `code-rules/<repo>.md` (`ReviewRulesMigrator`, a hosted service, C#): the records go under `## General` as `###` records with their ids, the title and tag say code rules. A note whose target exists is left alone (the start logs that it was left for you to merge), the target is created only when there is none, so a second run, or two PowerLoom processes starting at once, change nothing. An emptied `review-rules` folder is removed. Re-sort the migrated rules into categories in the note, or in a vault review.

## Writing (Better Review) and the single write API
`update_comment` (`decision_rule`, only from the person's own answer) and `assess_reviewer_comment` (`rule`, the lesson of a missed point) take, besides the rule, its applies-to and reason:
- `category`: a starter category, one the note the rule goes to already has (any casing), or a new one with `category_reason`. Anything else is refused.
- `scope`: `repo` (default) or `global`. A global rule goes to `code-rules/global.md` with the next `GR` id. A rule that repeats a known rule (same instruction and applies-to) takes that rule's scope and category and adds its source to it.
- `example`: `{ language, do, dont? }`.
- The similar-rule check runs in the agent over the repo's and the global rules and over the rules the run drafted already.
- A lesson that contradicts a rule is not saved: `assess_reviewer_comment` takes `rule_conflict` instead of `rule` (see Contradictions).

The notes are written by PowerLoom's API only (the single write API): Better Review's commit posts the run's rules to `POST /api/vaults/{vault}/code-rules/append` (`Features/Docs/CodeRules`, C#), once per scope, and the agent runner writes no note. The API reads the note, adds each rule under its category (a new section for a new category, with its reason), numbers it (`RV-nnn` or `GR-nnn`, never reused), merges a repeated rule's source (once per thread), and writes the note back under the note's lock file (`.<note>.lock`, the one every writer of a note takes), so appends at the same time get distinct ids and a person's edit is never overwritten. A draft carries an identity (a hash of the task and the rule): a retried commit adds nothing twice. The note's own line endings are kept. When the API writes nothing (a vault that isn't mounted, a note that stays busy) the answer is a refusal: the rules stay in the review's details (`rulesSaved` false, `rulesProblem` says why).

## Contradictions
No code looks for them (user decision, KI-033): word matching can't read meaning. The model that saves a rule (a chat, Better Review or another agent) checks it itself, **before saving**:
1. Read the active global rules and the affected repos' rules (`codeRules_read` or `read_code_rules`, no category filter: the other side may sit under another category) and each affected repo's coding skill.
2. Compare their meaning with the new or changed rule.
3. On a contradiction, show the person both texts and ask which wins instead of saving. By the user's standing policy a project rule (a repo rule, the repo's coding skill or instructions) wins over a global one; the person still decides.

The instruction is in the descriptions of `codeRules_add`, `codeRules_update` and `codeRules_promote` (one text, `codeRuleMeaningCheck.ts`) and of `codeRules_check`, in the vault's `POWERLOOM.md` and in the Better Review prompt. The add and update tools answer after the write, so they list nothing to compare: the read comes first.

Better Review has nobody to ask during a run: it gives no rule and puts both texts and the question in `rule_conflict` (a missed point, shown with the thread) or in the comment's reply (a decision), and in the summary's risks. Its run reads only the PR's repo, so for a global rule it says that other repos' rules weren't compared.

## Suggested replies
`assess_reviewer_comment` takes `suggested_reply`: required for the verdict `disagree`, optional for the others when the thread settles a decision not to fix. It is short, polite, in the person's voice and cites the rule or the code. It is stored on the reviewer note in the review's `details.reviewerNotes` (`suggestedReply`), carried with the verdict while the thread doesn't change. Nothing is posted to Azure DevOps; the review page shows it with a copy button.

## Reading
- `read_code_rules` (agent tool): the active rules of the repos the run opened plus the global ones, grouped by category, optionally narrowed by `category` or by the `path` of a file (rules whose "Applies to" names its folders, file or language, and the general ones). It is the shared grant **Read code rules** (key `readCodeRules`), on by default for Better Review, planning and implementation, and switchable for any other agent in Config → Tools. It is not an owned action: an owner is one agent and always on, so it could not be given to others.
- `codeRules_read` (MCP, read-only): the same for a chat: `repos`, `category`, `path`. Like `codeRules_check` it reads the chat's own vault, whatever vault the call names (the tools take no `vault`).
- `codeRules_check` (MCP, read-only, formerly `reviewRules_check`): duplicates within a note, `repeatsOfGlobal` (an active repo rule that repeats or overlaps an active global rule: the same instruction and applies-to, or a title that close for the same applies-to; each is a duplicate to fix) and a coding skill's coverage. It does not look for contradictions (see Contradictions).

## Changing rules from a chat (MCP)
The tools below are changing tools: each asks the user what is needed, shows the final text, and calls after the user's yes. They take the chat's own vault and post to PowerLoom's API (`Features/Docs/CodeRules`, `CodeRules` and `CodeRuleEditor`, the one writer: note lock, the note's line endings kept, ids never reused); a refusal comes back as the tool's error with its reason, never as a crash.
- `codeRules_add` (`POST …/code-rules/add`): `scope` repo or global (`repo` for a repo rule), `category`, `rule`, `appliesTo`, `why`, `source` and an optional `example` `{ language, do, dont? }` (`language` is letters, digits and `_ + . # -` only; a repo name is letters, digits, spaces and `. _ -` only: both end up in the note's markdown). The status line is `> **Active** · decision · Created: <date>`; the next free id; the same active rule only gets the source. **A repo rule that repeats an active global rule (same instruction and applies-to) is refused (409) with the GR id.**
- `codeRules_update` (`…/update`): `id` (and `repo` for an RV rule), any of `rule`, `appliesTo`, `why`, `example` (replaces the old one), and `changeReason`, which is added to the status line as `· Updated: <date> (<reason>)`. A retired rule is refused. Changing a repo rule's `rule` or `appliesTo` into a repeat of an active global rule is refused (409) like `add`. Replacing the `example` replaces only the `**Example**` block (its Do / Don't code); text a person wrote after it stays.
- `codeRules_retire` (`…/retire`): `id`, `reason` and `replacedBy`. With `replacedBy` the status line becomes `> **Retired** · … · replaced by <id> (<date>)`; without it the heading gets `[RESOLVED]` and the status ends `· resolved (<date>)`. The reason goes on a `- Retired: <reason>` line.
- `codeRules_promote` (`…/promote`): repo rules (`rules`: `repo`, `id`, optional `repoPart`) become ONE new GR rule with the wording you give; its `Source` merges the repo rules' sources (plus an optional `source`). Each repo copy is retired as `replaced by GR-nnn`, or, with `repoPart`, trimmed to that instruction (and `Updated:` says the shared part moved). The global note is written first; nothing is written when a named rule is missing or retired, or when a `repoPart` repeats an active global rule. If a write fails part-way the answer (500) lists what was written and what was not; running the same promotion again finishes it (a repo copy already retired as replaced by that global rule, or already trimmed for it, counts as done, and the global rule is the same one, its sources not repeated).

## One fix task for all open comments
`review_createFixTask` (command `review.createFixTask`, `vault` and `prId`) asks PowerLoom's API (`POST /api/reviews/{prId}/fix-task`, `Features/Reviews/FixTask`) to make one task of the new action **Fix** (`fix`). It is made by the user only: nothing creates it by itself, and the review page has the button.
- **The task:** it belongs to the PBI among the work items the PR links (a PBI first, else a bug, else any other); its note names the PR and **its source branch** and the ids of its comments (open or answered; the text of each is in the run's block, below). Withdrawn, fixed and outdated comments are left out, and so are comments an open fix task (open, in progress or blocked) already has (the note's last line, `<!-- review-fix pr=<id> comments=<ids> -->`, says which). With nothing left, no PBI, or an unknown PR it is refused with the reason. **Budget:** a task takes the comments, in file and line order, while they fit about 60,000 characters (`ReviewFixBudget`: each issue and answer counted up to 3,000 characters, plus a fixed part per comment, so at most 300 comments); the others stay open with no fix task, the result names them (`leftOut`) and says so, and the next "Fix all in a task" or `review_createFixTask` call takes them (the API makes the next task straight away; the review page, which shows the open task instead of the button, says how many open comments are in no task). The run's `<fix-task>` block (`fixBlock`) lists every comment of the task once, in full up to the same 3,000 characters per issue or answer, read from the review: a comment withdrawn or fixed since is labelled so, and the run is refused when none of the task's comments is left. It is not a task type of the Tasks page or of a schedule (they refuse it): it needs a review's comments.
- **One at a time:** the API holds an advisory lock on the review while it checks and creates, so calls at the same time make one task and the others find it.
- **The action:** `fix` is a task action (label Fix) of the AB work model: action + PBI + note. The implementation agent takes it (`handles: ["implement", "fix"]`) with the same grant, **Write implementations**, whose writer is picked by the task's type: `FixWriter` for a fix task, `ImplementationWriter` for an implement task. It reuses the implementation agent rather than adding one: the run machinery (workspace lease, sandbox, tool policy) is the same, and only the plan and GSD are left out.
- **The run:** no plan gate. The workspace is a worktree of the PR's source branch (`branch` = `baseBranch` = the branch, no GSD), through the normal workspace lease and the sandbox. The branch is fetched and the worktree **fast-forwarded to the remote's tip** before the run (`followsRemote`): commits an earlier run made stay, and a branch with commits on both sides (it diverged) is refused with a clear message, never reset or merged; the implementation tool policy refuses the ship step and the shell refuses a push, so it commits locally and never pushes. `write_fix_result` takes every comment of the task once, fixed (what changed, where) or not fixed (why); the answers are the run's outputs, and the task can't complete without it.
- **Fails closed:** before a run starts the task is blocked, with the reason, when it names no review, the pull request or its repo is gone or disabled, or the source branch can't be fetched from the remote (it is fetched into the repo's cache first); nothing is changed then.
- **Start:** a person starts it (the review page's Start, or `agent_run`); nothing starts it by itself. The agent's schedule (its cron) and the flow engine dispatch without `Explicit`, and the dispatcher leaves the tasks of `TaskActions.StartedByHand` (the fix task) open; Run now and `agent_run` dispatch with `Explicit` and start it, together with every other open task the agent takes. The review page's Start (and `agent_run` with `taskId`) dispatches with that one `TaskId` (`DispatchAgent`, `OpenAgentTasks.FindAsync`): only that fix task is validated and started.

## Other reviewers' comments (`pr.newComment`)
The PR sync raises `pr.newComment` as one batch per PR and sync (user decision 2026-11-14): the event carries every comment that check found new, in `threads` (the thread ids) and `comments` (thread id, author, file, line, text), so a flow on New PR comment gets one review task per PR per sync. A comment is never in two events: the review remembers what the sync saw, and the event's key is a hash of the comments it holds. A comment is remembered only after its event went out, so a failure in the bug lookups or the publish leaves it new for the next check. Each listed comment carries its ADO comment id. Your own comments, the PR author's and comments about a bug raise nothing.
