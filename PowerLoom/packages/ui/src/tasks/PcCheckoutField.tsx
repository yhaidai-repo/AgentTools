import type { PcCheckoutChoice } from "@powerloom/core";
import { Field } from "../components/Field";

const LABEL = "PC checkout (optional)";

// The checkout on this PC Better Review and Autotest read read-only (posted as `pcCheckout`): picked from the local
// repositories PowerLoom knows. Without any (no local repository, or no repos folder known to this app) it is typed, and the
// hint says where the list comes from.
export function PcCheckoutField({ choices, value }: { choices: PcCheckoutChoice[]; value: string }) {
  if (choices.length === 0) {
    return (
      <Field label={LABEL} hint="a full path under the repos folder; add a local repository in Settings to pick it from a list">
        <input name="pcCheckout" defaultValue={value} placeholder="D:\Projects\Repo\.claude\worktrees\branch" />
      </Field>
    );
  }

  return (
    <Field label={LABEL} hint="a local repository's main checkout; read read-only">
      <select name="pcCheckout" defaultValue={value}>
        <option value="">None</option>
        {choices.map((choice) => <option key={choice.path} value={choice.path}>{choice.name}</option>)}
      </select>
    </Field>
  );
}
