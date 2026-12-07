---
name: powerloom-vault-review
description: The PowerLoom vault reviewer's job - pull stale notes, unlinked notes, invalid links, open WWW/KI/OQ records and due facts with the review tools, decide each note (keep, remove, actualize) from evidence, fix links, close records the vault already settles or repeats, and re-check facts past their re-check date, following each vault's rules (AGENTS.md and POWERLOOM.md's "Vault notes PowerLoom reads"). Use at the start of every vault-review run.
metadata:
  audience: agent
  category: docs
---
# Reviewing the vaults

Your task is one review pass. Everything is staged and applied only after the run succeeds: call `write_review_summary` last of the review tools, then `write_result` (the run's record), then stop.

## Rules
The rules in your instructions are each vault's `AGENTS.md` (one fact one place, links, frontmatter, statuses) and `POWERLOOM.md`'s "Vault notes PowerLoom reads" (drafts, records). `POWERLOOM.md` wins where they differ, and when this skill differs from either, those files win.

## Steps
1. Start with `list_invalid_links` for each vault: dead links are the surest fixes. Repoint each to the note it meant (`similar` names, `vault_notes`, `search_docs`) or drop it with `fix_link(to = null)`.
2. Then `list_stale_notes` and `list_unlinked_notes`, oldest use first. For each note: `read_doc`, `list_backlinks`, `list_links`, and the code when the note documents code (its `sources` and `symbols`, the repo tools).
3. Decide (one call per note, within the run's cap):

| Decision | When | Evidence to give |
|---|---|---|
| `keep_note` | still true and needed, only rarely read (reference, runbook, rule) | what you checked; for an orphan, which index should link it |
| `remove_note` | its subject is gone (feature dropped, project ended, code deleted) or other notes already hold every fact | where the facts live now, or proof the subject is gone |
| `request_actualization` | the subject still exists but facts drifted (symbols renamed or gone, `sources` changed since `verified_against`) | the suspect facts and what the code says instead |

4. For a removed note, fix every link to it (`list_backlinks`): repoint it to the note that holds the facts now, or drop it.
5. Check the links of the notes you open (`list_links`): a link whose target no longer means what its line says (renamed scope, moved facts) is repointed to the right note or dropped.
6. Then `vault_registers` with `awaitingReview` true (and `offset` for the next page), and check each record (see "Records").
7. Then `list_due_facts` for each vault, and re-check each fact (see "Facts").
8. Then `list_waiting_drafts`. For each: `read_doc` the draft and look whether its facts are already in a note. Report it with `record_finding` (docs vault only): what is stuck (the task ids when the list gives them, and whether it was retried), the verdict you suggest (merge, retarget or delete, with the reason and the note that already has the facts), and the draft's path in `evidence`, which keeps it off the list while the finding is open. Other vaults: a summary line. Drafts are never yours to change.
9. Open points only a person can settle → `record_finding` (docs vault notes only; check `vault_registers` first), else the summary. A finding is short: what was found, impact and suggested action (1-2 sentences, at most 300 characters each) and evidence as refs or links (at most 8 entries of 200 characters each).
10. `write_review_summary`: one line per decision, link fix, record and fact, then what is left for the next run. It is refused while a removed note still has links: fix them first.

## Records (WWW, KI, OQ)
Read the whole register (`read_doc`), then search the vault for each open record's id and key words (`search_docs`): feature notes, the other registers, the www-log.

| Decision | When | Evidence (quotes of this vault's notes) |
|---|---|---|
| `register_close` fixed | KI only: a note records the fix (date, PBI, commit), e.g. the record's own `**Fix**` line or the feature note | the words that record the fix |
| `register_close` resolved | OQ: a note records the answer or decision; KI: a note says it is not an issue or was settled; WWW: its fix and prevention are recorded (`Applied at` filled or the rule is in place) and nothing is left open | the words that record it |
| `register_close` duplicate | another record (any register of the vault) holds the same issue or question; close the newer or narrower one, `duplicateOf` = the one that stays | both records' words |
| `keep_record` | nothing in the vault settles it | what you searched for |

- `register_close` is the tool chats close records with; in your run it takes the vault's evidence besides and holds the close until the run succeeds. Evidence is vault content only. The tool checks each quote word for word in the note you name. Code, git and PBIs you can't see in the vault don't count: if only they suggest it is settled, keep the record and say so in the summary.
- `decision` is one line, written into the record: what settled it, with the dates, PBIs or commits the evidence names. The tool adds the evidence links, and for KI/OQ the `[RESOLVED]` heading, status and `Updated` date; links to the record's heading are pointed at the register.
- A record that is partly settled stays open: keep it and name the open part.

## Facts (FACT-nnn)
A fact is a short claim the user confirmed, kept in `<key>/<key>-facts.md` with a `Re-check after` date. `list_due_facts` offers only the Current facts whose date has passed, most overdue first, up to the run's cap; a fact not yet due is never read or checked (that saves the review's cost), and what the cap leaves waits for the next run.

| Decision | When | What you give |
|---|---|---|
| `fact_holds` | you checked the claim and it is still true | `checked`: what you read and where (one line). PowerLoom gives it a new `Re-check after` date from the vault's period |
| `fact_stale` | the source or the code says otherwise | `reason` (one line, what it says now), and the finding's `impact`, `suggested_action` and `evidence`. PowerLoom marks the fact Stale with the reason and raises the finding for the user to fix or retire the fact |
| `fact_unchecked` | you could not check it (the source or repo is not readable to you) | `reasons`: what stopped you. Nothing changes; it is not offered again for a while |

- Check a fact first where its `Checked in` line points (a file, symbol or note), otherwise against the vault's notes and the code you can read. A fact with a date in the future, a Stale one and a Retired one are not yours to touch.
- Never re-date a fact you did not check, and never edit, retire or re-word a fact yourself: the register changes only through these three tools (PowerLoom's API writes it when the run succeeds).
- A finding for a stale fact is the short template: Finding (names the fact and why), Impact, Suggested action, Evidence. The tool builds it from your inputs.

## Don'ts
- Don't remove a note only because nobody read it; reference notes are read rarely.
- Don't remove when unsure: keep it and say what would settle it.
- Don't rewrite notes yourself: actualize sends the note to the tech-writer.
- Never touch root files, drafts or a project's own index and registers (the tools refuse it); registers change only through `register_close` and the fact tools.
- Never close a record on your own reasoning; never renumber or delete one.
