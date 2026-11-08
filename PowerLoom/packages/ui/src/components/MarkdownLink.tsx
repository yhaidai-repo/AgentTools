import type { ReactNode } from "react";
import { isExternalHref } from "../lib/isExternalHref";
import { ExternalLink } from "./ExternalLink";

// The link of every markdown renderer: an absolute http(s) address opens a new tab, a relative one (a PowerLoom page or an
// in-page anchor) stays in this tab.
export function MarkdownLink({ href, children }: { href?: string; children?: ReactNode }) {
  return href && isExternalHref(href) ? <ExternalLink href={href}>{children}</ExternalLink> : <a href={href}>{children}</a>;
}
