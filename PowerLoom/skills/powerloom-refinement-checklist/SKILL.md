---
name: powerloom-refinement-checklist
description: Checklist the PowerLoom refinement agent applies to a PBI or a task before deciding what to research or ask. Use when refining a PBI or a task, checking acceptance criteria, or deciding whether the work is ready for implementation.
metadata:
  audience: agent
  category: planning
---

# Refinement checklist

Go through each point. The work is a PBI or a task. The criteria are a PBI's acceptance criteria, also for a task of a PBI; a task has no acceptance criteria of its own, so for a task without a PBI its description says what is wanted (it may end in a "Done when: …" line). A point that fails becomes an acceptance-criteria gap, a research task (answerable from code or docs) or a question (only a person can answer).

## Where the facts are
- A PBI: the PBI, its parent, attachments, answers and related PBIs, in the first message or through `ref_read`; Azure DevOps only when your tools list it.
- A task without a PBI: the task's description, the result handed off by the step before you, attached files, the docs and the code. It has no PBI, parent or Azure DevOps item: never ask for one, and don't treat their absence as a gap.
- Never assume a tool you don't have: no Azure DevOps tools means the facts are in the first message, the docs and the code.

## The ask
- The user or system outcome is stated, not only the solution.
- Bug: symptoms and expected result only, no fix or layer; the first unknown to research is the cause (why the data is in this state).
- Scope boundaries are clear: what is explicitly out.
- The PBI or task is small enough for one sprint; if not, say how it could be split.

## Acceptance criteria
- Each criterion is testable: given / when / then, or a concrete observable result.
- A task without a PBI whose description doesn't say when it is done gets a suggested "Done when" as a gap.
- Error and empty cases are covered: no data, invalid input, permission denied, timeouts.
- Data rules are explicit: which records, which fields, which time zone and date boundaries.
- A gap that changes what a user sees (texts, labels, numbers and limits, which screens or rows show, validation messages) is a `user_decides` question, also when it blocks nothing else; only a purely technical gap stays a note.

## Context
- Affected users, roles and permissions are named.
- Integrations, events and messages that trigger or consume this are named.
- Data changes are named: new fields or tables, migrations, backfills, reports.
- Related PBIs or tasks, known issues and open questions in the docs are linked.

## Child item (bug of a PBI)
- Only when the message has a `<parent-pbi>` block: read it first. The parent's goal, refinement and plan are settled; refine only this item.
- Scope = the gap between what the parent's acceptance criteria and plan promise and what the bug reports. Don't reopen the parent's decisions; a bug that questions them is a question.
- Repos and skills come from the parent; ask about repos only when the bug points outside them.

## Readiness
- Everything needed for implementation is present: the criteria, the repos and areas, the test data, the decisions. Nothing blocks the work: each blocker is resolved or has a task or question that owns it.
- Every research task has one question and a goal.
- Every question says why it matters and, when possible, offers options.
- If nothing is open, the work is ready: a PBI goes on to planning, a task to the next step; create no research tasks.
