# Service token

PowerLoom's API (Kestrel on `127.0.0.1:5180`, `http://powerloom:8080` inside compose) accepts **writes only from PowerLoom's own
callers**. Every request that is not a GET, HEAD or OPTIONS needs `Authorization: Bearer <token>`; without it, or with a wrong
token, the answer is `401` ProblemDetails (`Service token required`) with `WWW-Authenticate: Bearer`. The token is compared in
constant time.

**Open without the token:** every GET (reads, `/health`, `/health/runner`, `/openapi/v1.json`, the Microsoft 365 OAuth
return page `GET /api/mail/oauth/callback`, which the browser calls). No write endpoint is a callback that cannot carry the token:
the runner's one callback (`POST /api/agent-runs/{taskId}/completed`) sends it.

**Reads stay open** on purpose: nothing in the inventory needed them closed, and the apps' pages read the database directly. A page
in the browser can still read the API (DNS rebinding); closing that is a separate step (Host header check or token on reads).

## The token

`POWERLOOM_SERVICE_TOKEN` in `.env` (git-ignored): 32 random bytes, hex. `scripts/install.ps1` and `scripts/deploy-web.ps1` generate it
when the line is empty or missing and never print it. Compose passes it to the API (`ServiceToken__Value`) and to every caller
that has `POWERLOOM_URL`: agent-runner, web, flow, config and mcp. The flow dev stack has its own value in `.env.flowdev`.

Callers send it through `createPowerLoomClient` and `withServiceToken` (`@powerloom/client`), which read
`POWERLOOM_SERVICE_TOKEN` from the environment; call sites do not handle it. Browser code never calls the API (it calls its own
app's `/api/*` routes), so no secret reaches a browser.

## Person token

The service token is shared by every caller, so `X-PowerLoom-Actor: human` on its own proves nothing: an agent-facing caller
(agent-runner, mcp) could send it and answer a permission question or a proposal, or send a mail reply, as a person. The API
therefore accepts the actor `human` only together with `X-PowerLoom-Person-Token: <token>` (`POWERLOOM_PERSON_TOKEN` in `.env`,
API setting `ServiceToken__PersonValue`), compared in constant time. Without it the request has no actor and the guards refuse
it (`403`); any other actor value passes through unchanged. One place decides: `PersonActors`, used by the close endpoint and the
mail reply endpoints.

`scripts/install.ps1` and `scripts/deploy-web.ps1` generate the token like the service token (32 random bytes, hex, never
printed). Compose passes it to the API and to the person-facing apps only: web, flow and config. Agent-runner and mcp do not get
it. `withServiceToken` and `createPowerLoomClient` (`@powerloom/client`) add the header to a call whose actor is `human` when
the environment has the token; server-side only, so no secret reaches a browser.

**Rollout:** while `POWERLOOM_PERSON_TOKEN` is empty, the API logs a warning at start and keeps trusting the actor header.
Deploy the API and the apps together (`deploy-web.ps1 -WithApi`) so both sides have the token.

## Rollout switch

`POWERLOOM_SERVICE_TOKEN_ENFORCE=false` in `.env` (API setting `ServiceToken__Enforce`, default `true`) lets every write through
again, with a warning in the API log, so a caller that does not send the token yet can be unblocked at a deploy. Recreate the API
to apply it, and set it back to `true` once the caller is fixed. A token that is enforced but empty refuses every write (logged as
an error at start).

## Operator access (curl, scripts)

Read the token from `.env` into the shell without printing it; the examples never echo it.

```powershell
$env:POWERLOOM_SERVICE_TOKEN = ((Get-Content .env | Where-Object { $_ -match '^POWERLOOM_SERVICE_TOKEN=' }) -replace '^POWERLOOM_SERVICE_TOKEN=', '' -replace '\s+#.*$', '').Trim()
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:5180/api/records -ContentType application/json -Headers @{ Authorization = "Bearer $env:POWERLOOM_SERVICE_TOKEN" } -Body '{"kind":"www","sourceId":"1"}'
```

```bash
POWERLOOM_SERVICE_TOKEN=$(sed -n 's/^POWERLOOM_SERVICE_TOKEN=\([^ #]*\).*/\1/p' .env)
curl -fsS -X POST http://127.0.0.1:5180/api/records -H "Authorization: Bearer $POWERLOOM_SERVICE_TOKEN" -H 'Content-Type: application/json' -d '{"kind":"www","sourceId":"1"}'
```

`scripts/Set-AiProviders.ps1` and `scripts/seed-demo-vault.mts` use `POWERLOOM_SERVICE_TOKEN` from the shell (the first also
falls back to `.env`); `install.ps1` reads `.env` itself. `scripts/Update-PowerLoom.ps1` (the self-update) reads it from `.env` and
sends its own `UPDATER_TOKEN` as well, which only the API holds (README "Updates").

## Deploy

Compose refuses to read the file while `POWERLOOM_SERVICE_TOKEN` is empty, so a manual `docker compose ...` (config, ps, up) fails
on an existing install until the token exists: run `scripts/deploy-web.ps1` (it generates the token before any compose call) or
`scripts/install.ps1` once, or set the line by hand. `deploy-web.ps1 -WithApi` without `-WithRunner` is refused while the running
agent-runner lacks the token (the new API would refuse its writes); use `-WithRunner`, or `-Force` to accept it. The apps (web,
flow, config, mcp) are recreated in every deploy, so they always get the token with the API.

An existing install needs the token before its next deploy: `scripts/deploy-web.ps1 -WithApi -WithRunner` generates it and
recreates the API and every caller together (compose refuses to start without it). The API and the callers must be recreated in
the same deploy: a new API with old callers refuses their writes (use the rollout switch for the gap).
