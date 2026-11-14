import { readFileSync } from "node:fs";
import type { SandboxImage } from "./models/SandboxImage";

// The general image when there is no catalog file: what Dockerfile.sandbox builds, named as sandbox-images.json names it.
const GENERAL_IMAGE_NAME = "${COMPOSE_PROJECT_NAME:-powerloom}-sandbox:${IMAGE_TAG:-dev}";

export function generalImage(env: Readonly<Record<string, string | undefined>> = process.env): SandboxImage {
  return { name: "general", image: expandImageName(GENERAL_IMAGE_NAME, env), description: "the general toolchains (Dockerfile.sandbox)" };
}

const IMAGE_VARIABLE = /\$\{(COMPOSE_PROJECT_NAME|IMAGE_TAG)(?::-([^}]*))?\}/g;

/**
 * An image name of the catalog with its two variables filled in, as compose fills them in its own file: the compose project
 * and the tag of the stack (`${COMPOSE_PROJECT_NAME}-sandbox:${IMAGE_TAG:-dev}`), so a stack never starts another stack's image.
 * An unset or empty variable takes its default (`:-`).
 */
export function expandImageName(image: string, env: Readonly<Record<string, string | undefined>> = process.env): string {
  return image.replace(IMAGE_VARIABLE, (_match, name: string, fallback: string | undefined) => env[name]?.trim() || fallback || "");
}

/** The images a vault may pick (design agent-sandbox, phase 3b); the first is the default. Without a file, the general one. */
export function readImageCatalog(path: string | undefined, env: Readonly<Record<string, string | undefined>> = process.env): SandboxImage[] {
  if (!path) {
    return [generalImage(env)];
  }

  const images = (JSON.parse(readFileSync(path, "utf8")) as { images?: SandboxImage[] }).images ?? [];
  const valid = images.filter((entry) => typeof entry.name === "string" && typeof entry.image === "string" && entry.name.length > 0 && entry.image.length > 0);

  return valid.length > 0 ? valid.map((entry) => ({ ...entry, image: expandImageName(entry.image, env), description: entry.description ?? "" })) : [generalImage(env)];
}

/** The catalog entry a vault picked: the first one for an empty name, null for a name the catalog doesn't have. */
export function imageNamed(catalog: SandboxImage[], name: string): SandboxImage | null {
  return name.length === 0 ? catalog[0] : catalog.find((entry) => entry.name === name) ?? null;
}
