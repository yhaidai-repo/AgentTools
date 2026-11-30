import type { ActionLink } from "./ActionLink";

export interface ActionResult {
  ok: boolean;
  message: string;
  /** A page the message points to, such as the Google Cloud page that turns an API on. */
  pageLink?: ActionLink;
}
