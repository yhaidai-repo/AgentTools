# PowerLoom Configuration

The Settings of PowerLoom as an app of its own (phase 7 of the Flow plan; the other two apps are Management, `apps/web`,
and Flow, `apps/flow`). Every tab of the old web `/settings` is a page here, a link in the header (`/` redirects to the first):
`/integrations` (Azure DevOps, the Azure kinds agents read, Confluence, Mail and GitHub), `/sync` (PBI sync, mail sync, pull requests, cleanup), `/repos`, `/data` (Read SQL,
Local SQL, the Google account with Drive and Calendar), `/devhub`, `/agents` (the shared daily budget and framework, then web search, sandbox, browser,
sensitive data and the other vaults chats may use) and `/ai` (Claude token, Codex, chat app). The old `/settings` and `/settings?tab=…` redirect to the
matching page. The Google sign-in is `/settings/google-drive/*`. Adding and removing vaults is in the vault button of
this app's header, which opens the Vaults dialog.

Management's agent Config page (one agent's own settings) stays in Management.

## Run
- Dev, against the compose stack's database and API: at the repo root
  `DATABASE_URL=postgres://<user>:<password>@127.0.0.1:5442/<db> POWERLOOM_URL=http://127.0.0.1:5180 npm run powerloom:dev:config`,
  then open <http://127.0.0.1:3130/integrations>.
- Compose: service `config` in `PowerLoom/docker-compose.yml` (same image as web, host port `CONFIG_PORT`, default 3130; the
  dev stack `docker-compose.flowdev.yml` uses 3180 through `.env.flowdev`). `scripts/deploy-web.ps1` recreates it with web.
- Checks: `npm run typecheck -w @powerloom/config`, `npm run test -w @powerloom/config`, `npm run build -w @powerloom/config`.

## Environment
| Variable | Default | Used for |
|---|---|---|
| `DATABASE_URL` | – (required) | every read: the settings, the vaults, the agents' shared settings |
| `POWERLOOM_URL` | – (required for writes) | the settings endpoints and the sign-in flows, through `@powerloom/client` |
| `WEB_URL` | `http://127.0.0.1:3100` | the header's Management ↗ link and the link to the Agents page |
| `FLOW_URL` | `http://127.0.0.1:3120` | the header's Flow ↗ link |
| `VAULT_PATH`, `REPOS_ROOT`, `CONTINUE_FOLDER`, `VAULTS_DIR`, `SANDBOX_IMAGES` | – | texts the Settings page shows and the folders the Vaults dialog offers (`/vaults` is mounted read-only) |

The vault is the cookie `powerloom_vault`, shared by the three apps on 127.0.0.1 (cookies ignore ports); Management and Flow have
the vault switch; Configuration shows that vault and adds and removes vaults. Management links here with `CONFIG_URL` (default
`http://127.0.0.1:3130`); `/settings` and its sub-paths on Management redirect to the same path here.

## Writes
Every change goes through PowerLoom: the settings endpoints (`powerloom.PUT …`, `lib/powerloom.ts`) or an action run with
`lib/actionContext.ts` (`runConfigAction`: repositories, cleanup, sandbox, browser, sensitive data, vaults, the shared
agent settings). The Google OAuth client is a Desktop app, so its loopback redirect accepts this app's address
(`/settings/google-drive/callback` on port 3130 or 3180).
