# Mail sync and the New mail trigger

PowerLoom reads the mail of **connected mailboxes** (Gmail, Microsoft 365 / Outlook, any IMAP server), read only, per vault. It
replaces the separate Outlook exporter and the `outlook` folder source.

Each mail is handled once and does two separate things:

1. **Link job.** ADO work item links in the mail sync those PBIs, and each new PBI publishes **New PBI**, as the folder import did.
   Needs the vault's Azure DevOps settings; without them the mail is still handled (the link job is skipped). A vault has **one**
   link job, set in Configuration → Sync → **PBIs from meeting mails** (`GET` / `PUT /api/vaults/{vault}/mail/link-job`). It reads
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

## What a run does
- The schedule, the switch and the cap per mailbox and run are the vault's import settings (Configuration → Sync → Mail sync; the same ones as the
  meetings import). **Import now** on the Backlog also reads the mailboxes. The mail sync runs on **its own sequential queue** (`mail`),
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

#### Received problem reports
A report desk flow stores each report mail it receives. The reporter's files stay on the received report for the author: neither
they nor the `.eml` are attached to the flow's task. A refused mail's task is cancelled with the reason (its execution ends as
cancelled). At most `PROBLEM_REPORT_MAX_PER_SENDER_PER_DAY` reports (default 20) are taken from one sender per UTC day; more are
refused. Reading the reports needs the service token, and approving, dismissing and sending a reply also the actor header
`X-PowerLoom-Actor: human`. Approving or dismissing closes the report desk task (a running one finishes its run). A reply that
didn't go out is sent from the report's page (`POST /api/problem-reports/received/{id}/reply`). An approval cut off by a restart
returns to the author after 15 minutes. The vault's artefact cleanup removes answered, dismissed and refused reports with their
files after the keep period (default 90 days, 0 = never), at most `PROBLEM_REPORT_MAX_REMOVED_PER_CLEANUP` (default 200) per run.
A report approved without a reply is settled by that approval. One whose reply was meant but didn't go out stays until it is sent
or the report is dismissed (its record stays). The mail itself stays in
the mailbox and in the mail sync's own copy.

### Gmail and Microsoft 365: the OAuth apps
Each install registers its own apps. Enter their client id and secret in Configuration's integration settings (API:
`PUT /api/vaults/{vault}/mail/oauth`); the secrets are stored like the other integration secrets and never shown again.

**Redirect URI.** Both apps must list `https://<where the browser reaches PowerLoom's API>/api/mail/oauth/callback`, for example
`http://localhost:8080/api/mail/oauth/callback`. PowerLoom builds the same address from the setting **`Mail__PublicBaseUrl`**
(`Mail:PublicBaseUrl`, for example `http://localhost:8080`); set it on the PowerLoom service (`docker-compose.yml`). It is the only
source of the address: a sign-in request can't name another. The summary (`GET /api/vaults/{vault}/mail`) shows the address
PowerLoom will send.

#### Google Cloud (Gmail)
1. Open the Google Cloud console, create or pick a project, and enable the **Gmail API** (APIs & Services → Library).
2. APIs & Services → **OAuth consent screen**: choose *External* (or *Internal* for a Workspace), add yourself as a test user while
   the app is in *Testing*, and add the scope `https://www.googleapis.com/auth/gmail.readonly` (read only).
3. APIs & Services → Credentials → **Create credentials → OAuth client ID**, application type **Web application**. Under
   *Authorised redirect URIs* add the redirect URI above.
4. Copy the **client ID** and **client secret** into Configuration.
5. A *Testing* app's refresh tokens expire after 7 days; publish the app (*In production*) for a lasting connection. The read-only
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
read-only scope). Open it in a browser; the provider returns to the callback, PowerLoom trades the code (the secret and the tokens
never reach the browser) and keeps the refresh token. A sign-in works once and expires after 15 minutes. Access tokens are refreshed
when they expire; Microsoft's rotated refresh tokens are saved.

## Moving from the Outlook exporter
`tools/outlook-export`, the `outlook` import source and its folder (`import-inbox/outlook`) are gone. Unregister the exporter's
scheduled task (`Register-PowerLoomMailTask.ps1 -Unregister`, from an older checkout), connect the same mailbox here, choose it for
the link job (its subjects default to the exporter's two), and add a New mail flow for any subject a flow should start on. Old `pbi_import` rows stay
as history. The import inbox folder remains for the meetings import (`tools/audio-capture`).
