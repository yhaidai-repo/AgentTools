<!--
What the update popup shows (scripts/Deployment.ReleaseNotes.ps1). Newest section first. A section is
"## YYYY-MM-DD" (optionally followed by " - a title") and 3 to 8 user-facing points, each a "- " (or "* ") line; a
long point may continue on the indented lines under it. No commit subjects, no internals. The popup is titled by the newest section's date and folds older new sections under
"Earlier". A section is offered to a PC whose own copy of this file doesn't have that heading yet, so give every
release a new heading. At most 3 sections and 20 points are sent.
-->

## 2026-12-01 - Flows, Coordinator and Configuration

- Flow app: build agent workflows on a canvas, run them on a PBI or a task, and follow every execution step by step. Flows can also start by themselves on a new PBI, bug, pull request, mail or draft, or on a schedule.
- Coordinator flows: one Coordinator agent runs the whole flow. It calls planning and implementation, answers technical questions and approves hand-offs when the flow is on Auto.
- Configuration app: integrations, mail, sync, data access and agent settings in one place, each integration with its own on/off switch.
- Connected mail: Gmail, Microsoft 365 or IMAP per vault. Mail from trusted senders starts New mail flows, and you can send a problem report to the author.
- Agents: pick the model and effort per task, see the sub-agents of a run with their cost, add your own tools as custom actions, and let the Inspector look inside suspicious files safely.
- Management: Tools and Skills tabs, a work schedule with estimates and a PowerLoom calendar in Google Calendar, and reviews where only blocker and major comments block.
- Updates from the app: this popup offers each new release, with rollback if the update fails. A release that adds an optional app (DevHub, web search) asks once whether to install it.
- Times show in your time zone. The daily cleanup and the vault review run at 21:00, and a job missed while the PC was off runs once when it's back.
