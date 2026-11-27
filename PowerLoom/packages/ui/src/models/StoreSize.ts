// One store's measured size as PowerLoom reports it; `note` says why it is unknown or incomplete.
export interface StoreSize {
  store: string;
  bytes: number;
  note?: string | null;
}
