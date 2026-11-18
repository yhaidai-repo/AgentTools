import type Docker from "dockerode";
import { isNotFound } from "./dockerErrors";

/** Pulls the image unless the daemon has it already. */
export async function ensureImage(docker: Docker, image: string): Promise<void> {
  if (await hasImage(docker, image)) {
    return;
  }

  const progress = await docker.pull(image);

  await new Promise<void>((resolve, reject) => docker.modem.followProgress(progress, (error: Error | null) => error ? reject(error) : resolve()));
}

async function hasImage(docker: Docker, image: string): Promise<boolean> {
  try {
    await docker.getImage(image).inspect();

    return true;
  } catch (error) {
    if (isNotFound(error)) {
      return false;
    }

    throw error;
  }
}
