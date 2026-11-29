import type { PbiChoice } from "@powerloom/core/src/models/PbiChoice";
import type { ReactNode } from "react";
import type { FormAction } from "./FormAction";

// What an app tells its New PBI form.
export interface PbiFormAppProps {
  /** The app's action that creates the PBI; the page it redirects to opens on it. */
  action: FormAction;
  accept: string;
  cancelHref: string;
  /** What the bar says before a refusal does. */
  note: ReactNode;
  /** The parent picker's search: the vault's PBIs matching the text by title or id, newest first, a few at most (the app asks its database). */
  searchParent: (text: string) => Promise<PbiChoice[]>;
  /** The vault's enabled repositories, which research and planning clone. */
  repos: string[];
  /** Where the Repositories panel's "turn them on" link goes; the app's own /settings when unset. */
  settingsHref?: string;
}
