---
name: powerloom-run-suites
description: "Run PowerLoom's test suites (.NET, Pester, typecheck, npm tests per package) so the user can follow them: Run-Suites.ps1 in the background, each suite's start and end relayed to the chat as it appears. Use whenever you verify PowerLoom: after a change, a merge or before a release, in full or for some suites, in your own session or in a brief you give a sub-agent."
metadata:
  audience: powerloom
  category: testing
---

# Running PowerLoom's suites

A full run takes 30-40 minutes. The user follows it suite by suite, so never wait for it silently.

## Before the run
- **One suite run at a time on a PC**: the .NET suite times out beside another heavy job, in any checkout. Check first;
  any output means a run is going, so wait for it or ask the user:

  ```powershell
  Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -match 'Run-Suites\.ps1|dotnet(\.exe)?"? test ' } | Select-Object ProcessId, CommandLine
  ```

- `npm ci` at the repository root, once per checkout.
- Docker running for the .NET suite.

## Run
From the `PowerLoom` folder of the checkout you verify, **in the background** (your host's background command; a foreground
call times out long before the run ends):

```powershell
pwsh -NoProfile -File scripts/Run-Suites.ps1
```

| Parameter | Runs |
|---|---|
| none | every suite |
| `-Only dotnet,pester,typecheck` | the named suites |
| `-Only npm` | the tests of every npm package |
| `-Only npm:@powerloom/core` | one package's tests |

## Relay each line
The script prints one line when a suite starts and one when it ends:

```text
▶ pester started 14:02
✖ pester passed 210 failed 1 in 3:12: Set-ReportAddress.accepts a mail address
```

- Tell the user each new line, as it is, as soon as it appears: watch the background command's output, or read
  `logs/suites-status.json` (each suite's `state`, counts, times and `failedTests`; the run's `state` and `processId`).
- Where your host wakes you on new output, use that; otherwise check about once a minute.
- A status that says `running` while no process has its `processId` is a run that was stopped: say so.
- A sub-agent that runs the suites reports only at its end, so run them from the session the user is reading.

## After the run
- The exit code is 0 only when every suite passed.
- A failed suite's full output is in `logs/suites/<suite>.log` (`log` in the status file). Read it before saying why.
  A suite that failed with `failed 0` broke before its tests, for example on a build error.
- Re-run only what failed with `-Only`. The status file then holds that run alone, so report the full run's result first.
