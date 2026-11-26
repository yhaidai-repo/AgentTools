// The process gets none of PowerLoom's environment (tokens, connection strings): only what Deno needs to start.
export function scriptEnvironment(denoCache: string): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    DENO_DIR: denoCache,
    DENO_NO_UPDATE_CHECK: "1",
    NO_COLOR: "1",
  };
}
