# Browser service

User decision 2026-10-30: browsing is a PowerLoom capability ("a browsing tool for agents"). Until now the agents'
browser came from DevHub on the user's PC, which started a Playwright MCP per case and proxied it. DevHub keeps only
what it was built for: starting the vault's apps and holding the dev secrets.

## What moves, what stays

| Piece | Before (DevHub, host) | After |
|---|---|---|
| Case lifecycle (open, MCP proxy, close, idle timeout) | `DevHub/Browser/BrowserService.cs`, one case for the whole PC | `apps/browser` (`browser` compose service), one case per owner (run or chat session) |
| Playwright MCP 0.0.83 + Chromium | installed by `Start-DevHub.ps1`, host Chrome, headless or a window | in the `powerloom-browser:live` image, Chromium headless only |
| Recordings (video, trace, screenshots) | a folder on the PC | the `browser-recordings` volume, `/recordings/<owner>/<case>/`; the web app's run and task pages play and link them (see Recordings) |
| Screenshot image for the Demonstration guide | `GET /browser/image` | `GET /image` of the browser service |
| Recording cleanup (PowerLoom API, daily) | `/browser/artifacts/owners`, `DELETE /browser/artifacts/{owner}` | the same two calls on the browser service |
| `http_request` (API cases of the auto-test agent) | DevHub sent it from the host with secrets filled in | the browser service sends it through the browser egress proxy; the runner fills the secrets |
| Secret names, secret values | `/browser/secret-names`, typed inside DevHub | DevHub `/secrets/names`, `/secrets/value`, `/secrets/redaction`; the browser service types the value |
| Starting apps, logs, stopping | DevHub | DevHub (unchanged) |

The agents' tools keep their names, inputs and texts' meaning: `browser_open`, `browser_close`, `browser_type_secret`,
every proxied Playwright MCP tool, `list_secret_names`, `http_request`. Only what is behind them changed.

## The service (`apps/browser`, `@powerloom/browser-service`)

A Node HTTP server behind a bearer token (`BROWSER_TOKEN`), no other runtime dependency than the pinned
`@playwright/mcp`, which it starts per case as a child process on a port of its own (loopback only: the MCP accepts
only localhost, so the service is the way in, as DevHub was).

| Endpoint | What |
|---|---|
| `POST /cases` `{owner, case, runId, allowedOrigins, redact}` | opens the owner's case: case folder, secrets file, MCP process with the case's proxy pass |
| `GET /cases` | the open cases (owner, case, run, started, expires); the runner closes the orphans of a run that never ended |
| `GET /cases/{owner}` | one case's status |
| `/cases/{owner}/mcp` | the MCP proxy (streamable HTTP, SSE passed through); remembers the MCP session id |
| `POST /cases/{owner}/type` `{element, target, text, submit}` | types a value through the case's MCP session; the value is replaced in the answer |
| `DELETE /cases/{owner}[?screenshots=drop]` | stops video and trace, closes the browser, zips the trace, deletes the secrets file (and, with `drop`, the case's images); returns the files |
| `GET /image?owner&caseName&file` | a PNG of a case folder as base64 (2 MB max, no paths) |
| `GET /artifacts/owners`, `DELETE /artifacts/{owner}?dryRun` | recordings per owner, for PowerLoom's cleanup |
| `POST /http-request` `{method, url, headers, body, contentType, allowedOrigins, redact}` | sends one request through the egress proxy, redacts the answer |
| `GET /health` | unauthenticated |

One case per owner; at most `BROWSER_MAX_CASES` (4) at once; a case nobody touched for `BROWSER_IDLE_MINUTES` (30)
closes so its recording is written; a stop of the service closes every case.

## Egress: the browser goes out through the egress proxy only

The browser container is on the internal network `powerloom-browser-egress` only; its one way out is the
`browser-egress` service, which runs the sandbox's egress proxy (`apps/sandbox/src/proxy`) in origin mode:

- Chromium is started with the proxy and a signed pass (`proxyToken.ts`, secret `BROWSER_PROXY_SECRET` shared by the
  browser service and `browser-egress`) that carries the case's allowed origins and an expiry. Playwright sends the
  pass as the proxy password; loopback goes through the proxy too (Playwright forces it for Chromium).
- An origin is `scheme://host:port` as the agent sees it (`OriginAllowlist`). Plain HTTP is forwarded for an allowed
  `http://` origin, a CONNECT tunnel is opened for an allowed `https://` origin on its port.
- `localhost`, `127.0.0.1` and `[::1]` are connected at `host.docker.internal` (`BROWSER_LOOPBACK_HOST`): an app the
  user runs on the PC (DevHub's stack) is reached as Docker Desktop forwards it; the page still sees `localhost`.
- PowerLoom's own UI is `http://web:3000` (the compose service name); `browser-egress` is also on the default network.
- `http_request` goes through the same proxy with the same pass, so the same allowlist applies.

Why a second proxy service and not `sandbox-egress` itself: the sandbox is an optional profile with its own internal
network and secret; the browser needs plain HTTP and any port, which the restore containers must never get. The code
is the same, the instances and their passes are not interchangeable.

HTTPS errors are ignored in the browser (`--ignore-https-errors`) and in `http_request`: local apps use dev
certificates the container doesn't trust; the allowlist, not the certificate, decides where traffic goes.

## The vault's Browser integration (Configuration → Agents → Browser)

Stored per vault under the setting key `browser`: `{ enabled, allowedOrigins }` (`packages/core/src/browserSettings.ts`).
An origin is `http(s)://host[:port]`, no path; `*.` before a domain allows its subdomains. At most 50.

- Web: the Browser form in Configuration → Agents → Browser.
- MCP: `settings_get` shows `browser: { enabled, allowedOrigins }`; `browser_saveSettings` (the `browser.saveSettings`
  action) changes it, ask-first (`templates/vault/POWERLOOM.md`).
- An agent gets the browser tools when the vault's Browser integration is on, the runner has `BROWSER_URL` and
  `BROWSER_TOKEN`, and the agent's Config has the Browser switch (`browser`) or, for agents saved before this change,
  the DevHub switch (`localStack`) on.

## Secrets stay in DevHub

- `browser_type_secret`: with the vault's DevHub on, the runner asks DevHub (`GET /secrets/value?name=`) and has the
  browser service type the value into the case; the agent never sees it. With DevHub off the tool answers that
  secrets need DevHub.
- At `browser_open`, with DevHub on, the runner passes DevHub's redaction values (`GET /secrets/redaction`: every value
  of 4+ characters but URLs); the service writes them as the MCP's `--secrets` file in the case folder (deleted at
  close), so the MCP keeps replacing a secret a page echoes.
- `http_request`: `{{secret:<name>}}` and `{{secret:<name>|basic}}` are filled by the runner with DevHub's values; the
  answer is redacted with the filled values and the redaction values. Without DevHub, a request with a placeholder is
  refused; one without placeholders is sent.
- `list_secret_names`: DevHub `GET /secrets/names`; without DevHub it says so.

The values pass through the runner's memory and the browser container (the case's secrets file, until close); they
are never written to the logs, the data access log or the agent's context.

## Packages

`packages/browser` (`@powerloom/browser`): `BrowserClient` and its models. A package of its own, like
`packages/devhub` and `packages/sandbox`, because it is one service's client used by the agents, the runner and the
MCP server; `packages/core` holds settings and actions, not clients of services. `packages/devhub` keeps the stack
and secrets calls only.

## Compose wiring

- `browser` (profile `browser`, image `<project>-browser:<IMAGE_TAG>`, live: `powerloom-browser:live`, from `Dockerfile.browser`: Debian Node 24, the pinned MCP, its
  Chromium; Playwright does not run on Alpine, so the app image can't host it). Networks: `browser-egress` only.
  Volume `browser-recordings:/recordings`. `web` mounts the same volume read-only (`BROWSER_RECORDINGS=/recordings`).
- `browser-egress` (profile `browser`, the app image, `npm run proxy:browser -w @powerloom/sandbox-service`). Networks:
  default and `browser-egress`.
- `agent-runner`, `mcp` and `powerloom` join `browser-egress` to reach the service; they get `BROWSER_URL`
  (`http://browser:3400`) and `BROWSER_TOKEN` (`Browser__Url`, `Browser__Token` for the .NET API).

## Migration

1. `.env`: `COMPOSE_PROFILES` gains `browser`; set `BROWSER_URL=http://browser:3400`, `BROWSER_TOKEN` and
   `BROWSER_PROXY_SECRET` (long random values).
2. Build `powerloom-browser:live` (compose builds it; `deploy-web.ps1 -WithRunner` does) and start the two services; recreate agent-runner, mcp and powerloom.
3. Configuration → Agents → Browser of each vault: switch it on, list the origins (e.g. `http://localhost:5000`,
   `https://localhost:5001`, `http://web:3000`).
4. Restart DevHub from the PC so it serves `/secrets/*`; it no longer has `/browser/*`.
5. Recordings already on the PC (DevHub's folder) stay there; nothing reads them any more, delete them by hand.

## Implementation notes

- The MCP checks the Host header; the service starts it with `--allowed-hosts 127.0.0.1:<port>` and calls it there.
- A case's MCP config (its proxy pass) and secrets file are in a folder outside the recordings, removed at close. A
  case's pass lives 24 hours (the idle timeout ends a forgotten case first); an `http_request` pass, 5 minutes.
- The data access log has its own kind `browser` (Tools tab: Browser) for the browser tools and `http_request`.
- The agent option "Headless browser" is gone: the container has no screen.
- Smoke-tested 2026-10-30 with the built image on an internal Docker network (no direct internet) and the proxy as a
  container: an app bound to the PC's 127.0.0.1 reached as `localhost` through the proxy and `host.docker.internal`, other origins refused (HTTP 403, HTTPS tunnel refused), redaction file applied, a secret typed and
  redacted, screenshot served by `/image`, `http_request` allowed and refused, close wrote the video and `trace.zip`.

## Out of scope: browsing an app inside a run's sandbox

A case knows its run id and has its own allowlist, which is the seam: a later change can let the sandbox service
publish a run's app on the browser network and add that origin to the run's case only. Nothing does that yet.

## Recordings (KI-030, KI-031; 2026-11-27)

- **Viewport and video size.** Every case's browser has one viewport, 1280×800 (the Demonstration renderer's frame size) (`--viewport-size`, `config.ts`), and
  `POST /cases` answers it in the case status; `browser_open` starts the video at that size. `browser_resize` is hidden
  from the agents, so the page keeps filling the frame.
- **Why the old videos showed a small page in a grey frame** (runtime-verified on RUN-7400): Playwright's tracing attaches
  to every new page's screencast at its own default (the viewport scaled to 800 px wide), synchronously, before the
  MCP's video does; the first client sets the frame size, so the video got 800×450 frames in its 1280×720 canvas.
  `browser_open` now opens the page (`about:blank`) before the video, then starts the trace: the video attaches first.
  A popup or a new tab opened later in the case can still get the small frames.
- **Per-agent settings** (Configuration → Agents → the agent's Options; autotest, and demonstration, which shares its
  options): Browser video On/Off, Browser trace On/Off, Browser screenshots Always / Only failed cases and bugs / Off.
  Defaults are On, On, Always (as before). With "only failed", `browser_close` takes `failed: true` to keep a case's
  images; otherwise the service removes them at close (`?screenshots=drop`). The agent still sees each screenshot it
  takes. The Demonstration guide reads its screenshots from the case, so keep them on Always there.
- **Viewing.** The web app reads the volume read-only: `/agents/runs/<id>/recordings/<case>/<path>` serves one file of
  that run's own folder (`powerloom-run-<id>`, behind `POWERLOOM_OWNER_PREFIX`; an invalid prefix shows no recordings),
  for a run of the selected vault only; every path part a plain name (no separators, no leading dot, at most 4 levels in
  the case), real path inside the run's folder, opened once (no link followed) and streamed from that handle, regular
  files only, `.webm`, images and `trace.zip` only; a file removed meanwhile is not found. The task page reads the
  volume only for test and demonstration tasks. Videos answer Range requests (seeking), traces download. The run page has a Recordings panel
  (player, screenshots, trace download), the task page a Recordings row per run linking to it.
- The daily cleanup (Settings' buffer, 14 days) is unchanged.

## Not done

- In-browser origin blocking (`--allowed-origins` of the MCP) is not set: the proxy is the boundary.
