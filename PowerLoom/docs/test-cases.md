# Test cases

The vault keeps the test cases Autotest plans, per repo and feature, in `test-cases/`. A test run reads the saved cases of the features it touches and reuses them, saves every case it plans, and a regression run replays the Active ones. People read, approve, retire and replay them on Management → Reviews → Test cases (a temporary tab), or from a chat.

## Files and format
- `test-cases/<repo folder>/<feature>.md` holds the cases of one feature of one repo. `<repo folder>` is the repo's **test cases folder** (Configuration → Repos, the "Test cases folder" under the repo's row; empty = the repo's catalogue name), so a repo whose name changes keeps its cases: set it before the first case is saved. `<feature>` is a slug `[a-z0-9][a-z0-9-]{0,59}`, by default the name of the feature's folder in the vault (`autotest`, `flow`). Files starting with `_` or `.` are not notes (`_ids` is the repo's lock).
- A new note gets frontmatter (`title: Test cases – <repo folder> · <feature>`, `type: register`, `repo`, `feature`, `feature_notes: [vault paths]`, `last_verified`, `tags: [test-cases, <feature>]`) and a header that ends `**One case, one place:** a case lives in one feature of one repo; cite it as <repo folder>/CASE-nnn, never copy it.` (`TestCaseRender.Header`).
- `feature_notes` are the feature's criteria: vault notes a run reads with `read_doc` and quotes in each case's `Source`.
- A record:

  ```markdown
  ### CASE-014 Start a regression for one feature
  > **Active** · agent · Created: 2026-12-04 · Updated: 2026-12-06 (expected follows OQ-052)
  - Criterion: A person reruns a feature's saved cases without a new plan
  - Source: [[powerloom-autotest-test-suite]] § Regression; PBI-41300 AC 2
  - Data: demo vault; feature autotest
  - Steps:
    1. Management → Reviews → Test cases
    2. Tick feature "autotest" → Run regression
  - Expected: a Test task opens in regression mode naming feature autotest
  - Last result: pass · 2026-12-06 · build 2026.12.6 · RUN-9120
  <!-- powerloom-case:3f2a9c1d07e4 -->
  ```

- **Ids** `CASE-nnn` are numbered per repo across all its feature notes, never reused and never renumbered, so a case keeps its id when it moves to another feature. Cite one as `<repo folder>/CASE-nnn`; `ref_read` reads it (a bare `CASE-nnn` that two repos have answers with both). `TC-<id>` stays Azure DevOps' test case (`read_test_cases`, `ref_read TC-…`): a case adopted from one keeps its `TC-<id>` in `Source`.
- **Status:** `Draft` (planned, not yet run in an approved run), `Active`, `Retired`. Any other status, or `[RESOLVED]` in the heading, reads as Retired. **Origin:** `agent` (Autotest), `hand` (a person: a chat, the tab or the editor), `ado` (adopted from an Azure DevOps test case).
- Fields are one line each, `Steps` a numbered list (1 to 30 steps); a title is at most 200 characters, every other field and step at most 2,000. `Data: none` is no data.
- **Machine-owned lines:** `Last result` (`<pass|fail|blocked|not_run> · <date> · <build or commit> · RUN-<n>[ · bug <id>]`, or `none`) and the identity marker `<!-- powerloom-case:<12 hex> -->` (a hash of the task, title and criterion of the run that added the case). A person edits everything else freely.
- Retired: the status line ends `· replaced by CASE-020 (<date>)` or `· retired (<date>)`, and a `- Retired: <reason>` line follows it. An edit adds `· Updated: <date> (<reason>)` to the status line.

## The single writer
Only PowerLoom's API writes the notes (`Features/Docs/TestCases`, C#: `TestCases`, `TestCaseEditor`, `TestCaseNotes`); the agent runner and the web read them from the vault mount and never write one.
- `POST /api/vaults/{vault}/test-cases/save` (Autotest's commit: cases and results, at most 50 of each per call), `/add`, `/update`, `/retire`.
- **Locks:** every change takes the repo's id lock (`test-cases/<repo folder>/_ids`) first and reads all of the repo's notes under it, then locks the notes it changes (`.<note>.lock`, the lock every writer of a note takes) and writes only the notes whose text changed. Ids stay distinct across features, and the same save twice writes nothing the second time. A note keeps its line endings.
- **Placing a run's case:** a case named by id is that case; a case whose identity marker is already in a note is that case (a retried commit adds nothing); a case with the same title and criterion as an active case of its feature (case, punctuation and spacing set aside) takes that case's id (`merged`); any other is appended to its feature's note with the next id of the repo. A case that passed or failed (`ran`) is saved Active, the others Draft; a Draft that ran becomes Active.
- **`basedOn`:** the version of a case is the first 12 hex characters of the sha256 of its record without the `Last result` line and the marker (LF line endings, trimmed: `TestCaseVersion`). A run reads it when it starts (`Version of CASE-n: …` in its first message) and sends it with a text change. A change whose `basedOn` is not the case's version now (a person changed it since) is refused for that case, so the person's text stays; so is a change of a Retired case, or one without `changeReason`. Results replace `Last result` whatever the version, Retired cases included.
- **New features:** a run (origin `agent` or `ado`) may start a feature without feature notes when its source is the PBI (user decision 2026-12-04, so no planned case is lost); a person's `add` needs `featureNotes` that exist in the vault. Named notes must exist (at most 5). A case or result that can't be written is refused on its own, with the reason; the others are saved.
- The vault review never trashes or relinks a note under `test-cases/` (`isProtectedNote`). No migrator, no owned file: the notes belong to the vault.

## Autotest
- **Task input:** a fenced ` ```test-suite ` block in a test task's description: `mode` build or regression, `repo`, `features`, `notes` (feature notes as criteria, at most 5), `build` (what is under test when no branch is named). `task_create` and `schedule_save` take it as `testSuite`; the New task form has the fields for type Test. A schedule or a flow's task target carries it with the description.
- **Build run** (every test run that is not a regression): the suite's repo is the block's, else the repo the run opened (a PBI run without a block included); a run with neither saves nothing and says so. The first message holds `<suite-features>` (the repo's features with Active, Draft and Retired counts and their feature notes), `<suite-cases>` (the Active and Draft cases of the block's features in full, each with its version) and `<criteria-notes>` (the notes to read; missing paths listed). `write_test_report` cases take `feature`, `source` and `repo` (several repos only), required for every case that is not a saved `CASE-<n>` while the run has a repo; a saved case is cited by ref `CASE-<n>` (or `<repo folder>/CASE-<n>`) and needs `change_reason` when its text differs. The commit saves the cases first, then writes the report with each case's `CASE` id; Suite changes lists what was added, changed or refused, and `suiteSaved` / `suiteProblem` say whether everything was kept.
- **Regression run:** the first message opens "Regression: replay the saved Active test cases …" and holds `<suite>` and `<regression-batch>`: no PBI, no analysis, no plan question (starting the task is the approval). The report's cases are the batch's, one result each; a case is never changed (`change_reason` is refused) and an outdated one is an `outdated_case` finding. A batch holds at most `maxRegressionCasesPerRun` (Autotest's option "Regression cases per run", default 12) Active cases; with cases left and a pass or fail in the batch the task runs again at once with the next batch (a Re-run begins at the first case). Draft cases are skipped and counted; the report has a Regression section per feature, and each case's `Last result` line is updated.
- **Grant:** "Read test cases" (`readTestSuite`) gives `testSuite_read` in runs; Autotest has it on by default. In a run it takes `features`, `status` (open, active, draft, retired, all), `lastResult`, `ids` and `search`, and reads the run's suite repo, then the repos it opened.
- The prompt is `packages/agents/prompts/autotest.md` (sections Test suite, Feature notes as criteria, Regression mode); the checklist is `skills/powerloom-autotest-checklist`.

## Chat tools (MCP)
- `testSuite_read` (read-only): `repos`, `features`, `status`, `lastResult`, `ids`, `search`: the features with their counts and the matching cases.
- `testSuite_check` (read-only): `repo`: duplicate titles in a feature, an id in two notes, `[[note]]` sources no note answers to, feature notes that don't exist, Active cases never run, features without feature notes. It does not judge whether a case still matches the product.
- `testSuite_add`, `testSuite_update` (any text part, `activate` for a Draft, required `changeReason`; a Retired case is refused), `testSuite_retire` (`reason`, optional `replacedBy`) change a note: ask the user, show the final text, call after their yes. They write the chat's own vault.
- A regression from a chat is `task_create` with type `test` and `testSuite` `{ "mode": "regression", "repo": "<repo>", "features": ["<feature>"] }`, then `agent_run` with the task id to start it now.

## The Test cases tab
Management → Reviews → Test cases (`/reviews?tab=cases`) reads the notes through core's parser. Filters: repo, feature, last result and search; pages of 25, 50 or 100. A band per feature (its feature notes, a tick to select it); a row opens to its steps, data, expected result and source. **Run regression** creates a test task for the ticked features of one repo and starts it; **Approve** makes a Draft Active; **Retire** asks for the reason.
