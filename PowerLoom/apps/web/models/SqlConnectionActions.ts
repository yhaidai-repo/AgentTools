import type { ActionResult } from "./ActionResult";

// The server actions behind one SQL connections card (Read SQL's or Local SQL's): the card's switch, a new connection, the
// connection test (typed string, or a saved connection by name), a connection's switch and its removal.
export interface SqlConnectionActions {
  saveSwitch: (previous: ActionResult | null, form: FormData) => Promise<ActionResult>;
  add: (previous: ActionResult | null, form: FormData) => Promise<ActionResult>;
  test: (previous: ActionResult | null, form: FormData) => Promise<ActionResult>;
  testSaved: (name: string) => Promise<ActionResult>;
  setEnabled: (name: string, enabled: boolean) => Promise<void>;
  remove: (name: string) => Promise<void>;
}
