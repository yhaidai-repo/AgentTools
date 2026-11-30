/** The vault an item belongs to when it is not the picked one, else null (the item is the picked vault's, or does not exist). */
export function otherVaultOf(owner: string | null, current: string | null): string | null {
  return owner !== null && owner !== current ? owner : null;
}
