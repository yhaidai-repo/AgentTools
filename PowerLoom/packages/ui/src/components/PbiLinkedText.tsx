import { Fragment } from "react";
import { splitPbiMentions } from "../lib/pbiMentions";
import type { MentionHrefs } from "../models/MentionHrefs";
import { HrefLink } from "./HrefLink";

// Every PBI mention in agent-written text (e.g. "Confirm repos for PBI-30270") links to that PBI's page; a versioned
// reference (PBI-30270:plan) to the PBI's latest result of that kind.
export function PbiLinkedText({ text, hrefs }: { text: string; hrefs: MentionHrefs }) {
  const parts = splitPbiMentions(text, hrefs);

  return <>{parts.map((part, index) => <Fragment key={index}>{typeof part === "string" ? part : <HrefLink href={part.href}>{part.text}</HrefLink>}</Fragment>)}</>;
}
