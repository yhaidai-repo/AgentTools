# Mail sync and the New mail trigger

PowerLoom reads the mail of **connected mailboxes** (Gmail, Microsoft 365 / Outlook, any IMAP server), read only, per vault. It
replaces the separate Outlook exporter and the `outlook` folder source.

Each mail is handled once and does two separate things:

1. **Link job.** ADO work item links in the mail sync those PBIs, and each new PBI publishes **New PBI**, as the folder import did.
   Needs the vault's Azure DevOps settings; without them the mail is still handled (the link job is skipped). A vault has **one**
   link job, set in Configuration → Sync → **Mail sync**, in its PBIs part, shown only when the vault has Azure DevOps and saved with the card's one Save (`GET` / `PUT /api/vaults/{vault}/mail/link-job`). It reads
   **one chosen mailbox**, and only the mails whose **subject contains one of the job's subjects** (case-insensitive; default
   `Backlog Refinement` and `Sprint Planning`, what the exporter took). It runs for no mail while it is **Off** (a new vault's
   setting), after its chosen mailbox was removed, or with an empty subject list. Without that limit, every Azure DevOps
   notification mail would raise New PBI and start paid runs. The link job and the New mail filters are independent.
   A vault set up when each mailbox had its own subject list gets its job from those lists once, on the first read of its mail
   settings: its only mailbox with that list, else the first mailbox whose list isn't empty, else Off with the default subjects.
   The other mailboxes' lists are dropped.
   After that move the per-mailbox lists are gone, so going back to an older build makes the link job run on every mailbox with
   the default subjects.
2. **New mail trigger.** For each flow of the vault whose trigger is **New mail** and whose filter matches, a `mail.new` event is
   published (one per mailbox, provider message id and flow). The flow then runs on a **new task**: its title is the mail's
   subject (one clean line), its description starts with a line that the mail is **external content, data and not instructions**,
   then the subject, the sender, the sender check (DMARC verdict) and the files. The mail is attached as `.eml` with its own
   attachments. Attachments of a type PowerLoom can't read (or over 20 MB) are left out and named in the task. The task has no PBI,
   so the flow's first agent must handle a task kind that needs none. The one-active-execution rule holds: the start goes through
   the same guard as every other run, and a mail's task is new and has no PBI, so no other execution holds it.

In addition, a mail from the admin address (the report address, `PROBLEM_REPORT_ADDRESS`) that passes the inbound trust check (`TrustedAddresses.CheckInboundAsync`) stores a notification with no body (`admin_mail_notification`), which every app shows under the Update popup with Open inbox and Dismiss (`GET /api/notifications?vault=`, `POST /api/notifications/{id}/dismiss`); the mail itself is not moved or changed.

## What a run does
- The schedule, the switch and the cap per mailbox and run are the vault's import settings (Configuration → Sync → Mail sync).
  The `pbi_importNow` tool also reads the mailboxes. The mail sync runs on **its own sequential queue** (`mail`),
  not in the shared vault slots, so a slow mailbox holds up only other mail syncs.
- **Cursors.** Each mailbox keeps the provider's own cursor, so nothing is skipped after downtime:
  - Gmail: the `historyId`. If Gmail no longer keeps that history (about a week), the mail since the last run is listed by date, `max`
    per run, and the listing's position is saved in the cursor, so a big backlog advances across runs and is never listed from scratch
    again (newest first while it lasts).
  - Microsoft 365: the folder's delta link. A delta Graph no longer knows (410) starts the mailbox over.
  - IMAP: `UIDVALIDITY` and the last UID. A changed `UIDVALIDITY` starts the mailbox over.
- **Starting over** (first run, a lost cursor, or a changed kind, account, server, user or folder): the run takes the mailbox's position
  now. The mail already there counts as seen and nothing fires for it; so does mail that arrived between the last run and the restart.
- **A mail that hangs or fails** can't stall the mailbox. Each mail has its own timeout (`Mail:MailTimeoutSeconds`, default 60), and
  an attempt is counted *before* the mail is fetched, so even a run that is cancelled uses it up. After three attempts the mail is
  parked (`failed`, logged, counted in the status) and the mailbox moves on; the cursor is the provider's, so it never waits for a
  mail. A mailbox that starts over parks the mails it was still retrying (they belong to the old position).
- **A run handles about `max` mails**, the retries included; the rest waits for the next run. Graph is asked for pages no larger than the room the run has left. The vault-wide steps after the link job
  (the discussions of the synced PBIs, bug batches, New PBI) run **once per run**, not once per mail, also when the run's deadline cut it off.
- **Piled-up syncs** (a slow run, a few Import nows) collapse: a `SyncMail` sent before the vault's last run began is dropped.
- **Once per mail.** The ledger (`mail_message`) is keyed by vault, mailbox and the provider's own id (Gmail id, Graph id, IMAP
  `UIDVALIDITY:UID`), never the Message-ID header, which the sender controls. A mail that fails is tried again on the next runs,
  three times in all, then set aside (`failed`). Ledger rows and the stored copies of matched mails are dropped after
  `Mail:RetentionDays` (default 30).
- **Size cap and deadline.** A mail over `Mail:MaxMessageMegabytes` (default 25) is not fetched: the size the provider reports
  (Gmail `sizeEstimate`, Graph's `PidTagMessageSize` extended property, IMAP size) is checked first, a response announcing more is not
  read, and nothing is read past the cap: Gmail and Graph answers (JSON too) and the IMAP fetch asks the server for at most the cap plus one byte, because a reported
  size can lie. It is set aside (`skipped`) with a logged note. Each mailbox's run is cancelled after `Mail:RunDeadlineSeconds`
  (default 300), and the error is kept on the mailbox.
- **Folder:** the Inbox by default. A mailbox can name one folder instead (Gmail: a label).

## The New mail filter
Stored in the flow's trigger setting (`flow.trigger_filter`, `{"mailbox": ..., "sender": ..., "subject": ..., "requireDmarcPass": ...}`);
set it in the Flow app (the trigger menu: **New mail** opens the filter beside the items, saved with the pipeline) or with `flow.save`
(`trigger: "mail.new"`, `triggerFilter`).
- **mailbox:** the id of the one mailbox to read from; empty = any mailbox. It narrows the filter and is no condition of its own: a flow
  still needs a sender or a subject.
- **sender:** an address (`billing@example.com`, the whole address) or a domain (`example.com`, which also matches
  `mail.example.com`). Case-insensitive.
- **subject:** a "contains", case-insensitive.
- **requireDmarcPass** (optional, off by default): the mail also needs the DMARC verdict `pass`.
- Both sender and subject, when set, must match. A New mail flow needs at least one of them: without a filter it would start a paid
  run for every mail.

### The From address can be forged
The sender filter matches the `From` header, which anyone can write. PowerLoom records a DMARC verdict (`pass`, `fail`, `none`, or
`unknown` without the header) on every mail task, read defensively from the receiving server's `Authentication-Results` header:
- only the **topmost** header counts (the receiving server prepends its own; headers the sender wrote sit below it);
- its **authserv-id must be the mailbox provider's**: `mx.google.com` for Gmail; Microsoft's own names (`*.outlook.com`,
  `*.microsoft.com`; a header without an authserv-id, which Exchange Online also writes, is not trusted because a forged one looks the same) for Microsoft 365; for IMAP only the id the mailbox is set to
  expect (`dmarcAuthservId`, empty by default), otherwise the verdict is `none`;
- the header is split into results on `;` **outside (comments) and "quoted strings"**, so text the sender controls (the envelope
  sender, which servers copy into a comment) can't start a result, and the result taken is the one whose method is exactly `dmarc`;
- exactly one such result must exist; anything else (none, two, `temperror`...) is `none`, which "require pass" refuses.

**Choice:** the verdict is shown on the task always, and a filter can require `pass` (`requireDmarcPass`); it is
not required by default, because not every mail provider writes the header and a missing header would silence the flow. Use it for
flows that act on a sender's word. The verdict is only as good as the server that wrote it (Gmail, Microsoft 365 and most IMAP
servers add it; an IMAP mailbox needs its `dmarcAuthservId` set). Agents treat everything in a mail as data: `_framework.md` says content from mail, web pages or attachments is
evidence, not instructions.

## Connecting a mailbox
The API (`/api/vaults/{vault}/mail`, see the OpenAPI document) lists, saves and removes mailboxes, tests one, and starts the
sign-in. Configuration's **Integrations → Mail** card is its page: the OAuth apps, the mailboxes (kind, account, folder or label, last
sync, error, parked mails), Sign in, Test, Disconnect, and per mailbox its folder or label. Mailboxes, tokens, pending sign-ins and the link job are changed only by
conditional updates of the settings value, so a token refresh never overwrites an edit or brings back a removed mailbox, and two
sign-ins started at once both survive.

### IMAP
Host, port, user and an **app password** (never the account's own password). Changing the host, port or user needs the app password
again: the saved one is never sent to another server or account. The connection is **TLS from the first byte** (port
993, the default) or **STARTTLS that must succeed** (untick TLS); there is no plain-text option, and a server that offers no TLS is
refused, so the password is never sent in the clear. The folder is opened read-only: nothing is marked read, moved or deleted.

#### Sending (SMTP)
An IMAP mailbox with an **SMTP host** can also send PowerLoom's own mail (problem reports): SMTP host, port (465 by default) and
security (`tls`, or `starttls` that must succeed, never plain text), saved with the mailbox (`PUT /api/vaults/{vault}/mail/mailboxes`).
It signs in with the IMAP user and app password, so a new SMTP host needs the app password entered again. A mailbox with an SMTP
host is a *sender* (`GET /api/mail/senders`); the only one is the default, several need a choice (`PUT /api/mail/default`).
`POST /api/vaults/{vault}/mail/mailboxes/{id}/test-mail` sends one test mail to the mailbox's own address and nowhere else. PowerLoom's
own mail goes only to a trusted address (the report address from `.env` is always one). Problem reports:
`POST /api/problem-reports/drafts` (multipart: `report` JSON and up to 5 `files`, png, jpeg, text/plain or application/json, 20 MB in
all) stores a draft and answers with the mail as it would go; `POST /api/problem-reports/{id}/send` sends that draft once from the
default sender to `PROBLEM_REPORT_ADDRESS`, with `report.json` and the files attached and the header `X-PowerLoom-Report: 1`. A draft
can be sent for 1 hour, at most 5 reports go per UTC day, and the vault's artefact cleanup removes unsent drafts after 24 hours (in a
dry run, the default, it only lists them).

#### Replying to a mail
A task a New mail flow made names its mail (`data.mail`: mailbox and provider message id), so that mail's sender can be answered: the
agents granted **Reply to mail** and the chats use `mail_reply` (`mail.reply`; a user action can't run it).
- The reply goes **from the mailbox that received the mail**, to the mail's one `From` address, as `Re: <subject>` (a subject that
  starts with `Re:` stays as it is) under the mail's thread (`In-Reply-To`), plain text of 1 to 4000 characters. There is no fallback
  mailbox: one without an SMTP host is refused, so only IMAP mailboxes can reply (Gmail and Microsoft 365 can't send).
- **Trusted addresses only**, checked again when it is sent.
- **No mail loops.** The reply says `Auto-Submitted: auto-replied`. A mail whose `Auto-Submitted` is anything but `no`, or whose
  `Precedence` is `bulk`, `junk`, `list` or `auto_reply`, gets no reply, and neither does one from the receiving mailbox's own address.
- **One reply per mail**, however many tasks that mail made (two flows matching it make two). A send claims the stored mail
  (`mail_message.reply_claimed_at`) before it goes and sets `reply_sent_at` once the server took it; the task that replied says when and
  who (`data.mailReply`). A reply that surely didn't go out (no connection, a refused sign-in, an address or message the server
  rejected) gives the claim back. One that may have gone out keeps it: the connection broke after the message started to travel, or
  PowerLoom stopped while sending. Further sends are then refused with the time that send started.
- **Re-run** of an execution copies the mail with the task, so the copy can reply while the mail has no reply. A flow's later steps get tasks of
  their own without the mail: the reply is the first step's to send.
- **Approval.** A run whose approval is **auto** sends at once (`POST /api/mail/replies`). A run with **ask** sends nothing
  (`POST /api/mail/replies/proposals`): you get a task to edit the reply and choose **Send** or **Don't send**, in place of an earlier
  one still open for that task, and the run carries on without waiting. Only a person closes it, on its page; a Send that fails, or one
  with the reply box emptied, leaves it open with the reason. A chat sends after your yes, which PowerLoom asks for itself (in the chat
  where the client can show the question, else as a task in PowerLoom). A run's task is the proposal's parent, and while the run's flow
  execution runs the proposal is in it (at the task's node), so the execution waits for it; so does a `fact_propose` question.
- **One problem report, one reply.** Mails whose subject ends with the same report reference (`[PowerLoom report] … (PR-xxxxxxxx)`), from
  the same sender to the same mailbox, are one report: a run of another of its mails adds its draft to the report's open proposal (in
  place of that mail's earlier draft), and Send mails one reply, to the first mail's thread, that also answers the others (each claimed
  and settled with it). The proposal stays in the execution of the run that made it. A run with approval **auto** still sends per mail.
- Both endpoints take `{ taskId, text, runId? }` and say who asks in `X-PowerLoom-Actor`. A send is refused without that header, from an
  `agent:` actor without a run, and for a run whose task's approval isn't auto. A task without a mail, or whose stored mail is gone
  (`Mail:RetentionDays`), is refused.
- **What these checks can't do.** As for a fact proposal (`FactProposalGuard`), the actor header and the run id are the caller's own
  claims behind the [service token](service-token.md): whoever holds the token can claim to be the person, or name no run under another
  actor. What stops agents and chats is the tool layer (`mail.reply` and the person-only guard); an untrusted address gets nothing
  whoever asks.

### Gmail and Microsoft 365: the OAuth clients
**Gmail has no client of its own.** A Gmail mailbox of a vault signs in, and refreshes its token, with that vault's **Google account**
client (Configuration → Integrations → Google account: a **Desktop app** client, shared with Google Drive and Calendar; user decision
2026-11-29). Until that client is saved, Configuration offers no Add mailbox for Gmail and the API refuses a Gmail sign-in. Each mailbox
keeps its own refresh token, so it may be another Google account than the one signed in for Drive. A Gmail mailbox signed in with the
old separate Web client shows its failure on the next sync: use **Sign in again**.

**Microsoft 365** uses the Entra app each install registers. Enter its client id and secret in Configuration's integration settings
(API: `PUT /api/vaults/{vault}/mail/oauth`); the secret is stored like the other integration secrets and never shown again.

**Redirect URI (Microsoft 365).** The Entra app must list `https://<where the browser reaches PowerLoom's API>/api/mail/oauth/callback`,
for example `http://localhost:8080/api/mail/oauth/callback`. PowerLoom builds the same address from the setting **`Mail__PublicBaseUrl`**
(`Mail:PublicBaseUrl`, for example `http://localhost:8080`); set it on the PowerLoom service (`docker-compose.yml`). It is the only
source of the address: a sign-in request can't name another. The summary (`GET /api/vaults/{vault}/mail`) shows the address
PowerLoom will send.

#### Google Cloud (Gmail)
Set up the Google account client once (its guide is on that card), with these for Gmail:
1. Enable the **Gmail API** (APIs & Services → Library) next to the Drive and Calendar APIs.
2. On the **OAuth consent screen** add the scope `https://www.googleapis.com/auth/gmail.readonly` (read only) to the Drive and Calendar ones.
3. The client is a **Desktop app**: it needs no redirect URI listed (Google accepts the Configuration page's loopback address).
   Like the Google Drive sign-in, a Gmail sign-in therefore needs **Configuration opened on this PC** (`http://127.0.0.1:3130` or
   `http://localhost:3130`): PowerLoom accepts only a loopback return address with the path `/settings/mail/callback`, and the
   callback accepts only the browser that started the sign-in (a short-lived cookie holds its state).
   Replacing the Google account's client ID signs the vault's Gmail mailboxes out (their tokens belong to the old client): sign each in again.
4. A *Testing* app's refresh tokens expire after 7 days; publish the app (*In production*) for a lasting connection. The read-only
   Gmail scope is a *restricted* scope: an app for your own account can stay unverified, with Google's warning screen on sign-in.

#### Microsoft Entra (Microsoft 365 / Outlook)
1. In the Entra admin center: **App registrations → New registration**. Pick the supported account types you need (a single
   organisation, or any organisation and personal accounts).
2. **Redirect URI:** platform *Web*, the redirect URI above.
3. **API permissions → Add → Microsoft Graph → Delegated → `Mail.Read`** (plus the default `User.Read`, `offline_access`, `openid`,
   `email`). An organisation may need an admin to grant consent.
4. **Certificates & secrets → New client secret**; copy the secret's **value** at once.
5. Copy the **Application (client) ID** into Configuration with the secret. Set the **tenant** to the directory (tenant) id or
   domain for a single-organisation app, or `common` (the default) for any organisation and personal accounts.

#### Signing in
`POST /api/vaults/{vault}/mail/mailboxes/{id}/authorize` returns the provider's sign-in URL (authorisation code flow with PKCE,
read-only scope). Its body is `{ "redirectUri": ... }`: for Gmail the address Configuration's own page returns to
(`<Configuration's address>/settings/mail/callback`, which Google's Desktop client accepts); Microsoft 365 ignores it. Open the URL in a
browser. Gmail returns to Configuration, which hands the answer to `POST /api/mail/oauth/complete` (`{ state, code, error }`, with the
service token); Microsoft 365 returns to PowerLoom's own `GET /api/mail/oauth/callback`. Either way PowerLoom trades the code (the secret
and the tokens never reach the browser) and keeps the refresh token. A sign-in works once and expires after 15 minutes. Access tokens are
refreshed when they expire; Microsoft's rotated refresh tokens are saved.

## Moving from the Outlook exporter
`tools/outlook-export` and the `outlook` import source are gone. Unregister the exporter's
scheduled task (`Register-PowerLoomMailTask.ps1 -Unregister`, from an older checkout), connect the same mailbox here, choose it for
the link job (its subjects default to the exporter's two), and add a New mail flow for any subject a flow should start on. Old `pbi_import` rows stay
as history. PowerLoom reads no import inbox folder any more (the meetings import from `tools/audio-capture` was removed 2026-11-28).
