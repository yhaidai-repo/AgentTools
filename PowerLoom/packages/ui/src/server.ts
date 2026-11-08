// What a layout (a server component) reads for the Vaults dialog: it uses the file system, so it isn't in the main entry,
// which client components import.
export { freeVaultFolders } from "./server/freeVaultFolders";
export { vaultsRootText } from "./server/vaultsRootText";
