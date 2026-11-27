import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Outcome } from "@powerloom/action-sdk/protocol";
import { ActionBuilder } from "./ActionBuilder";
import { actionFolders } from "./actionFolders";
import { BuildCache } from "./BuildCache";
import { checkedManifest } from "./checkedManifest";
import { COMMAND_TIMEOUT_SECONDS, LOAD_TIMEOUT_SECONDS } from "./constants";
import { Deadline } from "./Deadline";
import { DenoTool } from "./DenoTool";
import { filesHash } from "./filesHash";
import { loadedAction } from "./loadedAction";
import type { ActionFolder } from "./models/ActionFolder";
import type { ActionLoaderOptions } from "./models/ActionLoaderOptions";
import type { ActionLookup } from "./models/ActionLookup";
import type { ActionSource } from "./models/ActionSource";
import type { BuiltAction } from "./models/BuiltAction";
import type { LoadedAction } from "./models/LoadedAction";
import type { Toolchain } from "./models/Toolchain";
import type { VaultActions } from "./models/VaultActions";
import { readFolderFiles } from "./readFolderFiles";
import { ToolchainProbe } from "./ToolchainProbe";

/**
 * Loads a vault's actions. Its checks of an action's imports and syntax guard what goes into a bundle; what a running
 * script may do is bounded by the deny flags `ActionProcess` starts Deno with.
 */
export class ActionLoader {
  private readonly cache: BuildCache;
  private readonly deno: DenoTool;
  private readonly tempRoot: string;
  private readonly toolchain: ToolchainProbe;
  private readonly loadTimeoutSeconds: number;

  constructor(
    private readonly lookup: ActionLookup,
    options: ActionLoaderOptions,
  ) {
    const cacheFolder = resolve(options.cacheFolder);
    const denoCache = resolve(options.denoCache ?? join(cacheFolder, "deno"));

    this.deno = new DenoTool(options.denoPath ?? "deno", denoCache, options.commandTimeoutSeconds ?? COMMAND_TIMEOUT_SECONDS);
    this.cache = new BuildCache(cacheFolder);
    this.tempRoot = options.tempRoot ?? tmpdir();
    this.toolchain = new ToolchainProbe(this.tempRoot, options.sdkEntry);
    this.loadTimeoutSeconds = options.loadTimeoutSeconds ?? LOAD_TIMEOUT_SECONDS;
  }

  /**
   * Every action of the vault, loaded or with the reason it can't be; a broken action doesn't stop the others.
   * `progress` gets what is done so far after each action.
   */
  async load(vaultFolder: string, progress: (soFar: VaultActions) => void = () => {}): Promise<VaultActions> {
    const vault: VaultActions = { actions: [], errors: [] };
    const deno = this.deno.within(new Deadline(this.loadTimeoutSeconds));

    // One at a time: each build starts several Deno processes.
    for (const folder of await actionFolders(vaultFolder)) {
      addTo(vault, folder.name, await this.attempt(folder, deno));
      progress({ actions: [...vault.actions], errors: [...vault.errors] });
    }

    return vault;
  }

  private async attempt(folder: ActionFolder, deno: DenoTool): Promise<Outcome<LoadedAction>> {
    if (folder.problem !== null) {
      return { ok: false, error: folder.problem };
    }

    try {
      return await this.loadFrom(folder, deno);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);

      return { ok: false, error: `Couldn't load the action: ${reason}` };
    }
  }

  // The manifest is checked on every load, because the built-in actions it names may have changed since the build.
  private async loadFrom(folder: ActionFolder, deno: DenoTool): Promise<Outcome<LoadedAction>> {
    const files = await readFolderFiles(folder.path);

    if (!files.ok) {
      return files;
    }

    const manifest = checkedManifest(files.value, folder.name, this.lookup);

    if (!manifest.ok) {
      return manifest;
    }

    const source = { files: files.value, entry: manifest.value.entry, buildKey: filesHash(files.value) };
    const built = await this.cachedOrBuilt(source, deno);

    if (!built.ok) {
      return built;
    }

    return { ok: true, value: loadedAction(manifest.value, source.buildKey, built.value) };
  }

  private async cachedOrBuilt(source: ActionSource, deno: DenoTool): Promise<Outcome<BuiltAction>> {
    const toolchain = await this.toolchain.current(deno);

    if (!toolchain.ok) {
      return toolchain;
    }

    const cached = await this.cache.find(toolchain.value.key, source.buildKey);

    return cached ?? this.builtAndCached(source, toolchain.value, deno);
  }

  private async builtAndCached({ files, entry, buildKey }: ActionSource, { key, sdk }: Toolchain, deno: DenoTool): Promise<Outcome<BuiltAction>> {
    const builder = new ActionBuilder(deno, this.tempRoot);
    const built = await builder.build(files, entry, sdk, (bundle) => this.cache.store(key, buildKey, bundle));

    if (!built.ok && built.lasting) {
      await this.cache.storeFailure(key, buildKey, built.error);
    }

    return built;
  }
}

function addTo(vault: VaultActions, name: string, loaded: Outcome<LoadedAction>): void {
  if (loaded.ok) {
    vault.actions.push(loaded.value);
  } else {
    vault.errors.push({ name, error: loaded.error });
  }
}
