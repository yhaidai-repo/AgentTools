import { ExternalLink } from "./ExternalLink";

interface AppLinksProps {
  /** The Management app's address; leave it out in Management's own header. */
  managementUrl?: string;
  /** The Flow app's address; leave it out in Flow's own header. */
  flowUrl?: string;
  /** The Configuration app's address; leave it out in Configuration's own header. */
  configUrl?: string;
}

// The external links of every app's header (design powerloom-flow 2026-11-03, phase 7): the other apps, named after the
// app, in the same order and with the same titles everywhere. Rendered inside the header's nav, after its own pages.
export function AppLinks({ managementUrl, flowUrl, configUrl }: AppLinksProps) {
  return (
    <>
      {managementUrl && <ExternalLink href={`${managementUrl}/dashboard`} className="external" title="PowerLoom Management: dashboard, backlog, tasks, reviews, vault, agents">Management ↗</ExternalLink>}
      {flowUrl && <ExternalLink href={flowUrl} className="external" title="PowerLoom Flow: agent workflows on a canvas">Flow ↗</ExternalLink>}
      {configUrl && <ExternalLink href={`${configUrl}/settings`} className="external" title="PowerLoom Configuration: integrations, data access, shared agent settings, vaults">Configuration ↗</ExternalLink>}
    </>
  );
}
