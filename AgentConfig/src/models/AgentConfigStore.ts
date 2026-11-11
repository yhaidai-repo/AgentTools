import type { AgentDefinition } from "./AgentDefinition";
import type { AgentsGlobal } from "./AgentsGlobal";
import type { ConfigChange } from "./ConfigChange";
import type { ProviderLimit } from "./ProviderLimit";

// Any client (web UI, CLI, another app) reads and changes agent configuration through this interface.
export interface AgentConfigStore {
  /** Inserts missing agents and fills fields added in newer defaults; never overwrites saved values. */
  ensureDefaults(agents: AgentDefinition[], global: AgentsGlobal): Promise<void>;
  list(): Promise<AgentDefinition[]>;
  get(id: string): Promise<AgentDefinition | null>;
  /** Validates, saves and notifies listeners. Throws on invalid input. */
  save(agent: AgentDefinition): Promise<void>;
  /** Optional optimistic save for shared stores: false if another writer changed the definition since it was read. */
  saveIfUnchanged?(current: AgentDefinition, next: AgentDefinition): Promise<boolean>;
  /** Deletes an agent created in the UI and notifies listeners; a built-in agent is refused. */
  remove(id: string): Promise<void>;
  getGlobal(): Promise<AgentsGlobal>;
  /** Saves the global settings except `providerLimits`, which stay as stored: only `holdProvider` and `clearProviderLimits` change them, so a save made from settings read earlier never undoes a hold. */
  saveGlobal(global: AgentsGlobal): Promise<void>;
  /** Ends the hold of one provider, or of every provider; the pause and the other settings are left as they are. */
  clearProviderLimits(provider?: string): Promise<void>;
  /** Holds a provider's agents until `limit.until` in one atomic write, so a save of another global setting beside it is never lost; a hold that lasts longer is kept. */
  holdProvider(provider: string, limit: ProviderLimit): Promise<void>;
  /** Calls `listener` on every change, from any client. Returns an unsubscribe function. */
  onChange(listener: (change: ConfigChange) => void): Promise<() => Promise<void>>;
}
