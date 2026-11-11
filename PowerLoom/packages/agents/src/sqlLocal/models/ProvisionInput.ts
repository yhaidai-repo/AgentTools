export interface ProvisionInput {
  name: string;
  /** The host port the call names; the vault's remembered one, or the service's range, when left out. */
  port?: number;
}
