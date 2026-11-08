import { agentIdOf, isOpen, type ItemPage } from "@powerloom/core";
import { ExternalLink } from "@powerloom/ui";
import { webTaskUrl } from "@/lib/webUrl";

// The same cases as the web app's "Continue with <agent>": open questions, human tasks and findings, and every agent task.
// Flow has no agent chat, so the button opens the task in the web app.
const CHAT_KINDS = ["question", "human", "finding"];

export function ContinueInManagement({ item }: { item: ItemPage["detail"]["item"] }) {
  return hasChat(item) ? <ExternalLink className="button" href={webTaskUrl(item.id)}>Continue in Management ↗</ExternalLink> : null;
}

function hasChat(item: ItemPage["detail"]["item"]): boolean {
  if (agentIdOf(item.assignee) !== null) {
    return true;
  }

  return CHAT_KINDS.includes(item.kind) && isOpen(item);
}
