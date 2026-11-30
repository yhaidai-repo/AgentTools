import type { VaultIntegrations } from "@powerloom/core/src/models/VaultIntegrations";
import type { AgentColorSource } from "@powerloom/ui";
import type { MailboxChoice } from "./MailboxChoice";
import type { PipelineActions } from "./PipelineActions";
import type { PipelineView } from "./PipelineView";

/** What the workspace hands to its pipeline groups: every pipeline's view and the actions of the headers. */
export interface PipelineContextValue {
  views: ReadonlyMap<string, PipelineView>;
  actions: PipelineActions;
  /** Every stored agent in the config's order with its chosen colour: an agent node's colour. */
  agentColors: readonly AgentColorSource[];
  /** The agents that are turned off: their cards show it, and their steps wait until they are turned on. */
  pausedAgents: ReadonlySet<string>;
  /** The vault's connected mailboxes: a New mail trigger's filter picks one; null when they could not be read. */
  mailboxes: readonly MailboxChoice[] | null;
  /** Which outside systems the vault has: the trigger menu offers pull request triggers only with a source for them. */
  integrations: VaultIntegrations;
  /** The zone the vault's schedules are read in (its Work hours zone): a Schedule trigger's next runs are worked out in it, never shown or chosen. */
  scheduleZone: string;
}
