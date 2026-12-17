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

## 2026-12-17 - DevHub updates with PowerLoom

- An update now also restarts DevHub on the new version when no stack is running, so its new pages show up without restarting it by hand.

## 2026.12.1 - 2026-12-16 - Faster, lighter, flows that don't get stuck

- Faster and lighter: pages handle more than twice as many requests (+118%) with 65% less CPU each, lists open about 3 times faster (64% less waiting), and PowerLoom uses about 45% less memory. Azure DevOps, GitHub and Confluence syncs fetch only what changed.
- Flows no longer get stuck on tasks waiting for each other or on items you already answered, and they show why a step waits.
- A flow waiting for a free agent shows "queued", and you can stop or resume a flow from the list. Flow and Management show the same PBI page.
- You can finish a task's steps right inside the task, and a task closes by itself once what it asked for is set.
- Refinement with your answers runs once instead of twice, so it costs less.
- Links from a chat open in the right vault.
- The update window always fits on the screen: long notes scroll, and Update stays visible.
- The Azure helper sleeps when unused; the first Azure call after a pause takes about a minute longer.

## 2026-12-07 - Vault checks on your PC

- The update itself sets up the checks on this PC: Claude Code is told right after it writes a note that breaks the vault rules, and a vault kept in git refuses a commit that adds rule errors. PowerLoom must be running; otherwise nothing is blocked.
- A pre-commit hook of your own is left as it is.
- Rules your vault's AGENTS.md repeats from POWERLOOM.md are removed where you never edited them; the file as it was is kept in the vault's .powerloom-backup folder.
- The update log lists every change (the lines starting with "Vault setup").

## 2026-12-07 - Performance of every service

- Dashboard → Application shows the performance of every PowerLoom service, not only the API: pick API, Management, Flow, Configuration, MCP, agent-runner, the sandbox service, the sandboxes or the browser above the charts.
- New charts: CPU use for each service, the agent-runner's runs in progress, MCP's requests in progress and the sandboxes running. The sandboxes and the browser show memory and CPU (with the sandbox option installed).
- The history works without the telemetry viewer. PERFORMANCE_RETENTION_HOURS in .env keeps up to a week (24 hours by default), and PERFORMANCE_METRICS=off stops the services' samples.
- The Coordinator now plans the work schedule after its workers estimate: a flow set to Auto saves it, a flow set to Ask asks you to apply the new work schedule.
- Dead letters are now kept 7 days instead of 30, unless you saved your own period under Log retention.
- A failed sync no longer leaves a dead letter. When an Azure DevOps PBI or pull request sync of a vault fails twice in a row, Status (and Reviews, for pull requests) warns you until a sync succeeds, and the Dead letters card counts the last 24 hours.

## 2026-12-05 - Saved test cases

- Autotest keeps every test case it plans, per repo and feature, as notes in your docs vault, and reuses them the next time the same feature is tested, also for a PBI.
- Feature notes can be the criteria of a test: name them on a test task, and each case quotes the note it checks.
- Regression runs replay a feature's approved cases on the build under test without a new plan or question, a batch per run, until every case has a verdict.
- Reviews → Test cases lists the cases by repo and feature with their last result: run a regression for the ticked features, approve a draft case or retire one.
- The New task form takes the test suite fields for a Test task; on Configuration → Repos you choose the folder a repo's cases are kept in.
- In a chat, ask to read, check, add, edit or retire test cases; it shows the case and asks before it changes one. Ask for a draft to approve it later.
- Agents can write test cases without running them: with the new "Write test cases" switch (on for Autotest), a case an agent adds is a draft marked as written by an agent, and only you approve it.

## 2026-12-04 - Branches, reviews and facts

- A bug or task under a PBI can now have a branch of its own: set it with the branch tool (name it with the item's own id), instead of being tied to the top PBI's branch.
- Name the top PBI's id to put the item back on the parent's branch; the items under it that were on its old branch move with it.
- Without a branch of its own, a child item still works on its parent's branch. Its base branch and branch type stay on the top PBI.
- A local review can review a branch of any repo that has a checkout in your repos folder, including an Azure DevOps repo like PVS, without pushing the branch first.
- Agents and chats propose facts more readily: also what you tell them, and a claim with partial evidence (they say what is missing). Project knowledge goes to the project's facts, not to an agent's own memory.
- Custom actions now sit with the other actions in an agent's Access section, one line each: its switch, name, effect and description. What an action declares is folded under Details.
- A Claude run that works in its own worktree and is interrupted now continues its earlier conversation on the next run, instead of starting over.
- A loop on the Flow canvas is never left blank: in a Coordinator flow its closing call says "Coordinator decides", and a loop that breaks a loop rule shows the rule on that call instead of a number.
- An execution's page lists every question and task its steps wait for under Waiting on you, and no longer points you at an open question that holds nothing.
- An execution's heading and its row in the Executions list name the PBI it works on (id and title), or its task, instead of the flow and target.
- Agents can no longer get DevHub's own token (dev-hub-token): it is left out of the value names and never handed out; DevHub still hides it in pages and logs.
- An execution held only by a question or task of yours now reads "waits for you" (and sits under Needs you) instead of "running", and a step only never-called optional steps lead to now reads "optional, not called" at any depth instead of staying pending.

## 2026-12-03 - Chats and vaults

- A chat uses its own vault by default: every tool that takes a vault can leave it out.
- A chat can also use other vaults you allow, under Configuration → Agents → Other vaults for chats: one switch per other vault, saved as you flip it. For example, a chat opened in work-projects can record a known issue in personal-projects.
- The same rule holds for every tool: PBIs, tasks, questions, reviews, flows, schedules, references and attachments of a vault the chat may not use are refused, and the answer names the vaults it may use.
- A switch there applies to open chats on their next call.
- Agent runs still work in their own vault only.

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
