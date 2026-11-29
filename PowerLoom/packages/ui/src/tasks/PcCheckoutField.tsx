"use client";

import type { PcCheckoutChoice } from "@powerloom/core";
import { useState } from "react";
import { Field } from "../components/Field";

const LABEL = "PC checkout (optional)";
const OTHER = "other";
const TYPED_HINT = "a full path under the repos folder; add a local repository in Settings to pick it from a list";

// The checkout on this PC Better Review and Autotest read read-only (posted as `pcCheckout`): picked from the local repositories
// PowerLoom knows and their worktrees, or typed after "Other path…" (a path typed before a refusal comes back typed). Without any
// choice (no local repository, or no repos folder known to this app) it is typed, and the hint says where the list comes from.
export function PcCheckoutField({ choices, value }: { choices: PcCheckoutChoice[]; value: string }) {
  const isListed = value === "" || choices.some((choice) => choice.path === value);
  const [picked, setPicked] = useState(isListed ? value : OTHER);
  const [typed, setTyped] = useState(isListed ? "" : value);

  if (choices.length === 0) {
    return (
      <Field label={LABEL} hint={TYPED_HINT}>
        <input name="pcCheckout" defaultValue={value} placeholder="D:\Projects\Repo\.claude\worktrees\branch" />
      </Field>
    );
  }

  return (
    <Field label={LABEL} hint="a local repository's main checkout or one of its worktrees; read read-only">
      <select name={picked === OTHER ? undefined : "pcCheckout"} value={picked} onChange={(event) => setPicked(event.target.value)}>
        <option value="">None</option>
        {choices.map((choice) => <option key={choice.path} value={choice.path}>{choice.label}</option>)}
        <option value={OTHER}>Other path…</option>
      </select>
      {picked === OTHER && <input name="pcCheckout" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="D:\Projects\Repo\.claude\worktrees\branch" aria-label="PC checkout path" />}
    </Field>
  );
}
