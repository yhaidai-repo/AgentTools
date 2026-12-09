import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import type { MaintenanceLease } from "./models/MaintenanceLease";

const OWNER_PATTERN = /^[a-f0-9-]{36}$/;

// The deployment lease lives on the persistent sessions volume, so a restarted runner remains closed to new jobs.
// All acceptance/lease decisions are synchronous on the runner's event loop, before a job is claimed.
export class RunnerMaintenance {
  constructor(private readonly file: string) {}

  owner(): MaintenanceLease {
    try {
      return leaseOf(JSON.parse(readFileSync(this.file, "utf8")));
    } catch (error) {
      return this.leaseAfterReadFailure(error);
    }
  }

  isClosed(): boolean {
    return this.owner().kind !== "none";
  }

  ownerLabel(): string | null {
    const lease = this.owner();

    if (lease.kind === "held") {
      return lease.owner;
    }

    return lease.kind === "invalid" ? "invalid" : null;
  }

  acquire(owner: string): boolean {
    const lease = this.owner();

    if (lease.kind === "held") {
      return lease.owner === owner;
    }

    if (lease.kind === "invalid") {
      this.removeLease();
    }

    return this.createLease(owner);
  }

  release(owner: string): boolean {
    const lease = this.owner();

    if (lease.kind === "none") {
      return true;
    }

    if (lease.kind === "held" && lease.owner !== owner) {
      return false;
    }

    this.removeLease();

    return true;
  }

  private leaseAfterReadFailure(error: unknown): MaintenanceLease {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { kind: "none" };
    }

    if (error instanceof SyntaxError) {
      return { kind: "invalid" };
    }

    throw error;
  }

  private createLease(owner: string): boolean {
    mkdirSync(dirname(this.file), { recursive: true });

    const temp = `${this.file}.${randomUUID()}.tmp`;

    try {
      writeFileSync(temp, JSON.stringify({ owner }), { flag: "wx", mode: 0o600 });
      linkSync(temp, this.file);

      return true;
    } catch (error) {
      return this.ownsAfterLinkFailure(error, owner);
    } finally {
      this.removeFile(temp);
    }
  }

  private ownsAfterLinkFailure(error: unknown, owner: string): boolean {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw error;
    }

    const lease = this.owner();

    return lease.kind === "held" && lease.owner === owner;
  }

  private removeLease(): void {
    this.removeFile(this.file);
  }

  private removeFile(path: string): void {
    try {
      unlinkSync(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }
}

function leaseOf(value: unknown): MaintenanceLease {
  const owner = (value as { owner?: unknown } | null)?.owner;

  if (typeof owner !== "string" || !OWNER_PATTERN.test(owner)) {
    return { kind: "invalid" };
  }

  return { kind: "held", owner };
}
