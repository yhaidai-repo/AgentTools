import { createHmac } from "node:crypto";

const PASSWORD_CHARS = 32;

// SQL Server refuses a password with fewer than three of the four character kinds, and a hex digest has two: the fixed
// start gives it an upper-case letter, a lower-case letter and a digit, the rest is the HMAC. Same token and container
// name give the same password, so nothing is stored; a new token no longer opens the instances an old one started.
const POLICY_PREFIX = "Aa1";

export function sqlPasswordOf(token: string, containerName: string): string {
  const digest = createHmac("sha256", token).update(containerName).digest("hex");

  return `${POLICY_PREFIX}${digest.slice(0, PASSWORD_CHARS - POLICY_PREFIX.length)}`;
}
