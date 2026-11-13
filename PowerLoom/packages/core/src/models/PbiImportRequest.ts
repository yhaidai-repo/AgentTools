// One item for the link job (a mail from the mail sync): the PBIs it names, by id or by links in its content.
export interface PbiImportRequest {
  /** Who sent it, "mail" for the mail sync (older rows: "outlook"); shown in the Imports panel. */
  source: string;
  /** The item's id in the source (mail id, file name…); a re-sent item isn't imported twice. */
  sourceRef: string;
  title?: string;
  /** Who the item came from, e.g. a mail's sender. */
  from?: string;
  /** When the item happened in the source (ISO), e.g. a mail's received time. */
  occurredAt?: string;
  adoIds?: number[];
  /** Content whose ADO work item links name the PBIs. */
  html?: string;
  text?: string;
  /** Prepare the PBIs for refinement after the sync (default true). */
  prepare?: boolean;
}
