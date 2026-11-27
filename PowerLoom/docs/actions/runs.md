# User actions in agent runs and chats

A user action (a vault's `actions/<name>/` folder) is off until a person grants it, in Config, to an agent or to chats.
A grant is checked again at every call.

## What a call runs as
- A run: the agent (`agent:<id>`), in the task's vault, writing through PowerLoom's API, with the run id and the task.
- The script may invoke only the built-ins listed for user actions (`builtInAccess.ts`), in its own vault.
- An agent session gets only the actions that read and need no person's yes.

## An action that needs a person's yes
- A run asks a question with Approve and Reject on its task. The task waits; the next run is told the answer and the input.
- A chat asks through the client's own question. A client that can't show one gets a question in the vault's open items;
  the same chat session calls the action again after it is answered.
- One approval allows one call: the same build of the action (a hash of its folder's files), the same vault and input, by
  the same task and agent, or the same chat session. A code change or a new session needs a new yes.
- The yes is used once the script's process runs: a start that fails (DevHub down, the build gone) leaves it unused.
- A rejection stands for the task. A chat is told it once and may then ask again.
- Only a person answers: chats, agents and the Coordinator can't, and no run output can write the question answered.

## Repeats
- Resuming a run repeats no action call except `task.create` and `vault.capture`, which replay their staged writes, and
  `bug.report`, which counts its reports again (the same report answers with the bug it made). A user action's tool is
  never replayed (`replayOnResume`).
- Each built-in a run's call invokes gets an idempotency key, `<runId>:<tool call id>:<n>` (`n` from 0; Codex names no
  call id, so a random one stands for it).
- **No endpoint honours the key yet.** A call in flight when a run crashes may have written already, and the model may
  call it again after the resume. Only these refuse or fold a repeat on their own: `fact.propose` (same claim while its
  question is open), `failure.report` (same cause, same day), `register.close` (the record is closed), the trash actions
  (the file is gone). `pbi.create`, `www.create` and `register.add` do not.

## Data access log
- One row per call, for every user action: the tool, the action and its version. Never the input, the result or an error.
- A call whose script got it names the declared hosts and `ok` or `failed`.
- A call that never reached its script (no grant, waiting for a yes, rejected, a start that failed) is `refused` and names
  no host.
