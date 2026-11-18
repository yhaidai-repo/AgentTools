// The library ships its own types, but its package exports map points the ESM entry at a wrapper without them, which
// this project's module resolution can't pair; only what the host check reads is declared.
declare module "mongodb-connection-string-url" {
  export class ConnectionString {
    constructor(uri: string);
    readonly isSRV: boolean;
    readonly hosts: string[];
    readonly pathname: string;
    readonly searchParams: URLSearchParams;
    toString(): string;
  }
}
