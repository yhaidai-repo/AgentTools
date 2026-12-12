import type { Pool } from "pg";
import { FALLBACK_GLOBAL, mergeGlobal, refreshSystemAgent, refreshUserAgents } from "../defaults";
import { logFrameworkRefresh, logRefresh, shippedSkillNames } from "../shippedRefreshLog";
import type { AgentConfigStore } from "../models/AgentConfigStore";
import type { AgentDefinition } from "../models/AgentDefinition";
import type { AgentsGlobal } from "../models/AgentsGlobal";
import type { ConfigChange } from "../models/ConfigChange";
import type { ProviderLimit } from "../models/ProviderLimit";
import { isRemovable } from "../removable";
import { validateAgent, validateGlobal } from "../schemas";
import { CHANGE_CHANNEL, CLEAR_PROVIDER_LIMITS_SQL, HOLD_PROVIDER_SQL, SCHEMA_SQL, WRITE_GLOBAL_SQL } from "./postgresSchema";
import { runSchemaScript } from "./runSchemaScript";

// Saves notify every listener over LISTEN/NOTIFY, so a change from any client reaches the host at once.
export class PostgresAgentConfigStore implements AgentConfigStore {
  constructor(private readonly pool: Pool) {}

  async ensureSchema(): Promise<void> {
    await runSchemaScript(this.pool, "agent_config_schema", SCHEMA_SQL);
  }

  async ensureDefaults(agents: AgentDefinition[], global: AgentsGlobal): Promise<void> {
    const shippedSkills = shippedSkillNames(agents);

    for (const defaults of agents) {
      const refresh = refreshSystemAgent((await this.get(defaults.id)) ?? {}, defaults, shippedSkills);

      logRefresh(refresh);
      await this.write(refresh.agent);
    }

    for (const agent of refreshUserAgents(await this.list(), agents)) {
      await this.write(agent);
    }

    const stored = await this.readGlobal();
    const merged = mergeGlobal(stored, global);

    logFrameworkRefresh(stored, merged);
    await this.writeGlobal(merged);

    // Announced like a save: hosts that started first (e.g. a scheduler) would otherwise miss newly added agents.
    await this.notify({ kind: "global", id: null });
  }

  async list(): Promise<AgentDefinition[]> {
    const result = await this.pool.query("SELECT definition FROM agent_config.agent ORDER BY id");

    return result.rows.map((row) => row.definition as AgentDefinition);
  }

  async get(id: string): Promise<AgentDefinition | null> {
    const result = await this.pool.query("SELECT definition FROM agent_config.agent WHERE id = $1", [id]);

    return (result.rows[0]?.definition as AgentDefinition | undefined) ?? null;
  }

  async save(agent: AgentDefinition): Promise<void> {
    const checked = validateAgent(agent);

    if (!checked.ok) {
      throw new Error(`Invalid agent definition: ${checked.errors.join("; ")}`);
    }

    await this.write(checked.value);
    await this.notify({ kind: "agent", id: checked.value.id });
  }

  async getGlobal(): Promise<AgentsGlobal> {
    return mergeGlobal(await this.readGlobal(), FALLBACK_GLOBAL);
  }

  async saveIfUnchanged(current: AgentDefinition, next: AgentDefinition): Promise<boolean> {
    const checked = validateAgent(next);
    if (!checked.ok) throw new Error(`Invalid agent definition: ${checked.errors.join("; ")}`);
    const result = await this.pool.query(
      "UPDATE agent_config.agent SET definition = $3::jsonb, updated_at = now() WHERE id = $1 AND definition = $2::jsonb RETURNING id",
      [current.id, JSON.stringify(current), JSON.stringify(checked.value)],
    );
    if (result.rows.length === 0) return false;
    await this.notify({ kind: "agent", id: next.id });
    return true;
  }

  async saveGlobal(global: AgentsGlobal): Promise<void> {
    const checked = validateGlobal(global);

    if (!checked.ok) {
      throw new Error(`Invalid global agent settings: ${checked.errors.join("; ")}`);
    }

    await this.writeGlobal(checked.value);
    await this.notify({ kind: "global", id: null });
  }

  // One statement: the limit is merged into the stored settings by the database, so a concurrent save of the pause, the budget or
  // the framework is not overwritten, and a hold that lasts longer than this one stays.
  async holdProvider(provider: string, limit: ProviderLimit): Promise<void> {
    await this.pool.query(HOLD_PROVIDER_SQL, [provider, JSON.stringify(limit), limit.until, JSON.stringify({ ...FALLBACK_GLOBAL, providerLimits: { [provider]: limit } })]);
    await this.notify({ kind: "global", id: null });
  }

  async clearProviderLimits(provider?: string): Promise<void> {
    await this.pool.query(CLEAR_PROVIDER_LIMITS_SQL, [provider ?? null]);
    await this.notify({ kind: "global", id: null });
  }

  async onChange(listener: (change: ConfigChange) => void): Promise<() => Promise<void>> {
    const client = await this.pool.connect();

    client.on("error", (error) => console.error("agent config listener:", error.message));
    client.on("notification", (message) => {
      const change = parseChange(message.payload);

      if (change) {
        listener(change);
      }
    });

    try {
      await client.query(`LISTEN ${CHANGE_CHANNEL}`);
    } catch (error) {
      client.release(true);
      throw error;
    }

    return async () => {
      try {
        await client.query(`UNLISTEN ${CHANGE_CHANNEL}`);
      } finally {
        client.release();
      }
    };
  }

  async remove(id: string): Promise<void> {
    const agent = await this.get(id);

    if (!agent) {
      return;
    }

    if (!isRemovable(agent)) {
      throw new Error(`Agent "${id}" is shipped with the code and can't be deleted.`);
    }

    await this.pool.query("DELETE FROM agent_config.agent WHERE id = $1", [id]);
    await this.notify({ kind: "agent", id });
  }

  private async write(agent: AgentDefinition): Promise<void> {
    await this.pool.query(
      `INSERT INTO agent_config.agent (id, definition) VALUES ($1, $2)
       ON CONFLICT (id) DO UPDATE SET definition = excluded.definition, updated_at = now()`,
      [agent.id, JSON.stringify(agent)],
    );
  }

  private async readGlobal(): Promise<Partial<AgentsGlobal> | null> {
    const result = await this.pool.query("SELECT value FROM agent_config.global WHERE id = 1");

    return (result.rows[0]?.value as Partial<AgentsGlobal> | undefined) ?? null;
  }

  private async writeGlobal(global: AgentsGlobal): Promise<void> {
    await this.pool.query(WRITE_GLOBAL_SQL, [JSON.stringify(global)]);
  }

  private async notify(change: ConfigChange): Promise<void> {
    await this.pool.query("SELECT pg_notify($1, $2)", [CHANGE_CHANNEL, JSON.stringify(change)]);
  }
}

function parseChange(payload: string | undefined): ConfigChange | null {
  try {
    return JSON.parse(payload ?? "{}") as ConfigChange;
  } catch (error) {
    console.error("agent config change skipped:", error instanceof Error ? error.message : String(error));

    return null;
  }
}
