---
name: powerloom-one-by-one
description: "Walk the user through open items one at a time, each with a short plain description and options that resolve it: human tasks, questions, findings, open questions, known issues. Use when the user wants to go through, answer or clear many open items, or says one by one."
metadata:
  audience: powerloom
  category: planning
---

# Going through open items one by one

The user wants to settle a pile of open items without reading each one in full. You do the reading; each message gives them
one item they can decide on from that message alone.

## 1. Collect
1. The user defines the types. If they didn't name any, ask which to go through before listing anything: human tasks, questions,
   findings, open questions, known issues or What-went-wrong records. Never assume all of them, and never add a type they
   didn't name.
2. Take the vault and any PBI or project from the request; ask only when they aren't clear.
3. List only those types:
   - Human tasks, questions, findings: `task_list` once per type, with `kind` (`human`, `question`, `finding`), `status: "you"`,
     `period: "30d"` and `limit: 500`. It reaches back 30 days at most, so say that older items won't appear.
   - Open questions, known issues, What-went-wrong records: `vault_registers` with `kind` (`questions`, `issues`, `www`) and
     `openOnly: true`.
4. Order them: what blocks a PBI or an agent first, then the oldest. Keep items of one PBI or project together.
5. Tell the user the counts per type and where you start, in one or two lines. Don't list the items.

No `powerloom` tools in this chat: say so and stop.

## 2. Show one item
Read the item in full first: `task_get` for an id such as `HT-…`, `Q-…` or `F-…`, the register note for a `KI-…` or `OQ-…`.
Check what it points to when that takes a lookup or two, such as a linked PBI, or a known issue a later commit fixed. An item
that is already settled gets that as its recommended option, with the evidence. Don't start research for an item: what you
can't tell quickly, say you don't know.

Send one item per message, then end your turn and wait:

```
**3 of 17 · Q-38519-002 · PBI-38519**
**Which date starts the trial?**

The spec says "signup", but the import has no signup date, only the first login. Refinement waits on this; nothing else does.

1. **Use the first login (recommended):** it is the only date the import holds.
2. **Add a signup date to the import:** exact, but it adds work to this PBI.
3. **Dismiss:** the trial no longer needs a start date.
4. **Skip:** stays open.
```

## 3. Write the description
- **Heading:** position, id and PBI or project on one line, then the item as a plain question or action.
- **Body:** two or three short sentences at most: what is wrong or missing, what you found, what waits on it.
- Write for someone who hasn't seen the item. Explain or drop internal terms, run ids and class names.
- Keep what the decision needs, leave out how the item came about. Facts the item doesn't support are not added.
- A human task lists its steps, one short line each, and what the user has to do or report.

## 4. Suggest options
- Two to four options, then **Skip** last. Each is a bold decision plus one clause on its effect.
- Options are real ways to settle this item, using what it already offers (a record's **Options** and **Default**) before your own.
- Put the one you would pick first, marked `(recommended)`, with its reason in that clause. With no basis for one, recommend none and say what is missing.
- The option's text is what gets written, so name the outcome exactly: picking it is the user's confirmation, which these tools need.
- Offer closing an item only when closing fits: **Dismiss** for one that no longer matters, **Duplicate of OQ-012** when you saw the other record.

## 5. Handle the reply
| Reply | Do |
|---|---|
| A number or an option | Resolve the item with that text, then show the next item |
| Their own words | Write their words; if you had to reword them, show the final text first |
| A question | Answer it and show the options again; the item stays current |
| "Skip" | Leave it open and go on |
| "Stop" | Finish now (step 7) |

Show the next item in the same message as the result of the last one, starting with one line such as `Q-38519-002 answered.`

When an answer also settles other items, say which and ask before closing them.

## 6. Resolve the item
Call the tool right after the user's reply, so stopping loses nothing. Include `context` with known ids where the tool takes it.

| Item | Tool |
|---|---|
| Question `Q-…` | `item_close`: `decision: "answer"` or `"dismiss"`, with `resolution` |
| Finding `F-…` | `item_close` the same way. To keep it as a record, `finding_submit`: show the final title, text, default and options first and wait for a yes |
| Human task `HT-…` | `item_close`: `"done"` with one entry in `answers` per step (`""` skips a step) and a note in `resolution`, or `"cancel"` with the reason |
| Record `KI-…`, `OQ-…`, `WWW-…` | `register_close`: `status` `resolved`, `fixed` (known issues only) or `duplicate` with `duplicateOf`, and a one-line `decision` |

- A human task is `done` only when the user says they did it. If they haven't yet, skip it.
- Answering can unblock an agent task. Say so when it will start paid work.
- A tool that fails: tell the user, leave the item open, go on, and list it at the end.

## 7. Finish
End with a short table: resolved, skipped and failed items, each with its id and outcome, and what the answers unblocked.

## Several at once
When the user asks for a batch, send up to five items in one message, each its own block in the format above, so each can be
answered in its own reply. Match every reply to its item by id, and show the next batch once they are all answered or skipped.
