"use client";

import { useActionState } from "react";
import { ResultLine } from "@/components/ResultLine";
import { SettingsHead } from "@/components/SettingsHead";
import type { ActionResult } from "@/models/ActionResult";
import type { SqlConnectionActions } from "@/models/SqlConnectionActions";

// The card's head (Read SQL's or Local SQL's): its switch saves as soon as it flips, like the rows under it (user decision 2026-10-18).
export function SqlSwitchForm({ title, description, enabled, actions }: { title: string; description: string; enabled: boolean; actions: SqlConnectionActions }) {
  const [result, action] = useActionState<ActionResult | null, FormData>(actions.saveSwitch, null);

  return (
    <form action={action}>
      <SettingsHead key={String(enabled)} title={title} description={description} enabled={enabled} onToggle={(event) => event.currentTarget.form?.requestSubmit()} />
      {result && !result.ok && <p className="settings-body"><ResultLine result={result} /></p>}
    </form>
  );
}
