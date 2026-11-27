export interface ActionLoaderOptions {
  /** Where built bundles and their schemas are kept. */
  cacheFolder: string;
  /** The Deno executable; `deno` from the PATH when left out. */
  denoPath?: string;
  /**
   * Deno's own cache for builds, `deno` inside the cache folder when left out. `deno bundle` downloads esbuild into it on
   * first use, so a build with no network needs it filled beforehand.
   */
  denoCache?: string;
  /** Where each build's temporary folder is made; the system's temp folder when left out. */
  tempRoot?: string;
  /** The file `@powerloom/action-sdk` stands for; the installed package's entry when left out. */
  sdkEntry?: string;
  /** How long one Deno command of a build may take; 60 when left out. A command stopped there fails the build. */
  commandTimeoutSeconds?: number;
  /**
   * How long one load may spend on Deno commands; 300 when left out. An action it doesn't get built reports that and is
   * built by a later load: keep it above the time one build's commands may take together.
   */
  loadTimeoutSeconds?: number;
}
