import { ActionProcess, within, type VaultActions } from "@powerloom/actions";
import type { ActionLoader } from "@powerloom/actions/loader";
import { ACTIONS, mountedVaultRoot, type Action, type Outcome, type UserActionCatalog, type VaultUserActions } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { ActionListingRecorder } from "./models/ActionListingRecorder";
import type { ActionProcessFactory } from "./models/ActionProcessFactory";
import type { VaultLoad } from "./models/VaultLoad";
import { partlyLoaded } from "./partlyLoaded";
import { recordVaultActionListing } from "./recordVaultActionListing";
import { userActionOf } from "./userActionOf";

// The actions per vault: the built-ins and the user actions in the vault's mounted actions/ folder, built into one cache.
export class VaultActionRegistry implements UserActionCatalog {
  private readonly loading = new Map<string, VaultLoad>();
  private readonly lastLoaded = new Map<string, VaultUserActions>();

  constructor(
    private readonly db: PowerLoomDb,
    private readonly loader: Pick<ActionLoader, "load">,
    private readonly processOf: ActionProcessFactory = (host) => new ActionProcess(host),
    private readonly record: ActionListingRecorder = (vault, loaded) => recordVaultActionListing(db, vault, loaded),
  ) {}

  /** The built-ins and the vault's loaded user actions; the loader refuses a user action named like a built-in. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see ACTIONS
  async actionsFor(vault: string): Promise<Action<any, any>[]> {
    const loaded = await this.of(vault);

    return [...ACTIONS, ...(loaded.ok ? loaded.value.actions : [])];
  }

  /** Starts loading without waiting: a chat session opens however long the builds take and whatever they say. */
  preload(vault: string): void {
    void this.of(vault);
  }

  /** The vault's user actions once the whole load is done. */
  of(vault: string): Promise<Outcome<VaultUserActions>> {
    return this.loadOf(vault).done;
  }

  async within(vault: string, waitMilliseconds: number): Promise<Outcome<VaultUserActions>> {
    const load = this.loadOf(vault);
    const done = await within(waitMilliseconds, load.done, null);

    return done ?? { ok: true, value: partlyLoaded(this.lastLoaded.get(vault), this.userActionsOf(vault, load.soFar)) };
  }

  // Calls made while a vault loads share that load, so one folder isn't built twice at once. Every later call loads
  // again (builds come from the cache), so it sees the folder as it is then and retries what ran out of time.
  private loadOf(vault: string): VaultLoad {
    const running = this.loading.get(vault);

    if (running) {
      return running;
    }

    const soFar: VaultActions = { actions: [], errors: [] };
    const done = this.load(vault, (latest) => Object.assign(soFar, latest)).finally(() => this.loading.delete(vault));
    const load = { done, soFar };

    this.loading.set(vault, load);

    return load;
  }

  private async load(vault: string, progress: (soFar: VaultActions) => void): Promise<Outcome<VaultUserActions>> {
    const loaded = await this.loadFolder(vault, progress);

    if (loaded.ok) {
      await this.record(vault, loaded.value);
    }

    return loaded;
  }

  private async loadFolder(vault: string, progress: (soFar: VaultActions) => void): Promise<Outcome<VaultUserActions>> {
    try {
      const root = await mountedVaultRoot(vault, this.db);

      if (!root.ok) {
        return root;
      }

      const loaded = await this.loader.load(root.value, progress);

      return { ok: true, value: this.remembered(vault, this.userActionsOf(vault, loaded)) };
    } catch (error) {
      console.error(`loading the user actions of vault ${vault} failed:`, error);

      return { ok: true, value: failedLoad(error) };
    }
  }

  private remembered(vault: string, loaded: VaultUserActions): VaultUserActions {
    this.lastLoaded.set(vault, loaded);

    return loaded;
  }

  private userActionsOf(vault: string, { actions, errors }: VaultActions): VaultUserActions {
    const converted = actions.map((loaded) => ({ name: loaded.manifest.name, action: userActionOf(vault, loaded, this.processOf) }));

    return {
      actions: converted.flatMap(({ action }) => (action.ok ? [action.value] : [])),
      errors: [...errors, ...converted.flatMap(({ name, action }) => (action.ok ? [] : [{ name, error: action.error }]))],
    };
  }
}

// A failure of the whole load is a build error of the folder itself, as the loader reports an unreadable one.
function failedLoad(error: unknown): VaultUserActions {
  const reason = error instanceof Error ? error.message : String(error);

  return { actions: [], errors: [{ name: "actions", error: `Couldn't load the vault's actions: ${reason}` }] };
}
