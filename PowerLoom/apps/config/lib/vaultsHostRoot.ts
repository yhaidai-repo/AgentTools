// The vaults root on the PC (the containers see it as /vaults), with forward slashes.
export function vaultsHostRoot(): string | null {
  return process.env.CONTINUE_FOLDER?.trim().replaceAll("\\", "/").replace(/\/+$/, "") || null;
}
