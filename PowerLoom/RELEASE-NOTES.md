<!--
What the update popup shows (scripts/Deployment.ReleaseNotes.ps1). Newest section first. A section is
"## YYYY-MM-DD" (optionally followed by " - a title") and 3 to 8 user-facing points, each a "- " (or "* ") line; a
long point may continue on the indented lines under it. No commit subjects, no internals. The popup is titled by the
offered release's version (PowerLoom/VERSION), or without one by the newest section's date and the short commit, and folds
older new sections under "Earlier". A section is offered to a PC whose own copy of this file doesn't have that heading yet,
so give every release a new heading. At most 3 sections and 20 points are sent.
Do not write the version yourself: scripts/Publish-Release.ps1 stamps it in front of the newest heading when it publishes,
so a published heading reads "## 2026.12.3 - 2026-12-03 - title" (CalVer YYYY.M.N). It never changes a heading the release
branch already has. Every release also keeps its own branch "releases/<version>"; the branch "release" is the pointer the
PCs follow, and it can be moved to an earlier release (Publish-Release.ps1 -Version <version>).
-->

## 2026-12-05 - Saved test cases

- Autotest keeps every test case it plans, per repo and feature, as notes in your docs vault, and reuses them the next time the same feature is tested, also for a PBI.
- Feature notes can be the criteria of a test: name them on a test task, and each case quotes the note it checks.
- Regression runs replay a feature's approved cases on the build under test without a new plan or question, a batch per run, until every case has a verdict.
- Reviews → Test cases lists the cases by repo and feature with their last result: run a regression for the ticked features, approve a draft case or retire one.
- The New task form takes the test suite fields for a Test task; on Configuration → Repos you choose the folder a repo's cases are kept in.
- In a chat, ask to read, check, add, edit or retire test cases; it shows the case and asks before it changes one.

## 2026-12-02 - Updates that keep running

- The updater starts when you sign in to Windows and keeps checking, even when an update takes long or gets stuck.
- Each update brings the updater's own settings on your PC up to date, so you never need to set it up again.
- The update popup shows the release date and version of the update it offers.

## 2026-12-02 - Faster planning and fixes

- Planning fits the size of the work: a small change is planned and built in minutes without the full GSD workflow, a medium one gets a short plan with one check, and large work keeps the full path. The plan and build pages show which was used and why.
- Flows keep going after you answer a question, with no second planning task, and Stop and Cancel work on a task that waits for its agent's daily budget.
- Codex runs show their sub-agents on the run page, with what each was asked and its share of the cost.
- Chats and agents read tasks, runs, results and attachments only from their own vault.
- Agents get tool results exactly as written: names inside evidence and results are no longer changed.
- Problem reports carry the runs, tool calls and logs they are about, and their replies and proposals show in the report's flow execution, one reply per report.
- Mail from the author's address shows as a notification in every app, with a button to open the inbox.
- Confluence attachments download even when Confluence hands them to Atlassian's media service.

## 2026-12-01 - Flows, Coordinator and Configuration

- Flow app: build agent workflows on a canvas, run them on a PBI or a task, and follow every execution step by step. Flows can also start by themselves on a new PBI, bug, pull request, mail or draft, or on a schedule.
- Coordinator flows: one Coordinator agent runs the whole flow. It calls planning and implementation, answers technical questions and approves hand-offs when the flow is on Auto.
- Configuration app: integrations, mail, sync, data access and agent settings in one place, each integration with its own on/off switch.
- Connected mail: Gmail, Microsoft 365 or IMAP per vault. Mail from trusted senders starts New mail flows, and you can send a problem report to the author.
- Agents: pick the model and effort per task, see the sub-agents of a run with their cost, add your own tools as custom actions, and let the Inspector look inside suspicious files safely.
- Management: Tools and Skills tabs, a work schedule with estimates and a PowerLoom calendar in Google Calendar, and reviews where only blocker and major comments block.
- Updates from the app: this popup offers each new release, with rollback if the update fails. A release that adds an optional app (DevHub, web search) asks once whether to install it.
- Times show in your time zone. The daily cleanup and the vault review run at 21:00, and a job missed while the PC was off runs once when it's back.
