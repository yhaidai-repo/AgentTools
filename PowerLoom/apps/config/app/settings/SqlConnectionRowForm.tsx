"use client";

import { useState, useTransition } from "react";
import { ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { SqlConnectionActions } from "@/models/SqlConnectionActions";
import type { SqlConnectionRow } from "@/models/SqlConnectionRow";

// One connection: its switch saves at once; to change its string, remove it and add it again. Test signs in with the
// saved string.
export function SqlConnectionRowForm({ connection, actions, hostAddressOf = sqlHostAddress, defaultDatabaseText = "login's default" }: { connection: SqlConnectionRow; actions: SqlConnectionActions; hostAddressOf?: (port: number) => string; defaultDatabaseText?: string }) {
  const [isPending, startTransition] = useTransition();
  const [testResult, setTestResult] = useState<ActionResult | null>(null);

  return (
    <div className={`resource-row${connection.enabled ? "" : " off"}`}>
      <label className="row-switch">
        <input type="checkbox" checked={connection.enabled} disabled={isPending} onChange={(event) => startTransition(() => actions.setEnabled(connection.name, event.target.checked))} aria-label={`${connection.name} enabled`} />
        <span className="switch-knob" aria-hidden="true" />
      </label>
      <span className="resource-name-text">{connection.name}</span>
      <span className="resource-target">{connection.server} · {connection.database || defaultDatabaseText}{connection.hostPort ? ` · ${hostAddressOf(connection.hostPort)} on this PC` : ""}</span>
      <span />
      <span className="resource-actions">
        {actions.testSaved && <button type="button" className="secondary small" disabled={isPending} onClick={() => startTransition(async () => setTestResult(await actions.testSaved!(connection.name)))}>{isPending ? "…" : "Test"}</button>}
        <button type="button" className="danger small" disabled={isPending} onClick={() => startTransition(() => actions.remove(connection.name))}>Remove</button>
      </span>
      {testResult && <span className="resource-result"><ResultLine result={testResult} /></span>}
    </div>
  );
}

function sqlHostAddress(port: number): string {
  return `localhost,${port}`;
}
