import { createHmac } from "node:crypto";

const PASSWORD_CHARS = 40;

// Both secrets are derived from the service token and the container's name, so nothing is stored; a new token no longer
// opens the instances an old one started. The hex digest keeps the password free of characters a URL would need escaped.
export function mongoPasswordOf(token: string, containerName: string): string {
  return derive(token, `password:${containerName}`).toString("hex").slice(0, PASSWORD_CHARS);
}

// The replica set's key file: Mongo asks for 6 to 1024 base64 characters when authentication and a replica set are both on.
export function mongoKeyFileOf(token: string, containerName: string): string {
  return derive(token, `keyfile:${containerName}`).toString("base64");
}

function derive(token: string, purpose: string): Buffer {
  return createHmac("sha512", token).update(purpose).digest();
}
