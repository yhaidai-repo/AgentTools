// The part of Deno's global the SDK uses, so Node's type check reads the SDK without Deno's types.
export interface DenoRuntime {
  args: string[];
  stdin: { readable: AsyncIterable<Uint8Array> };
  stdout: { writeSync(bytes: Uint8Array): number };
}
