export interface ActionProcessOptions {
  /** The Deno executable; `deno` from the PATH when left out. */
  denoPath?: string;
  /** Where each call's temporary folder is made; the system's temp folder when left out. */
  tempRoot?: string;
  /** The script's V8 heap; 256 when left out. Typed arrays and buffers live outside it and are not counted. */
  maxHeapMegabytes?: number;
}
