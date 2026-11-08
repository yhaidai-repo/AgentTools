// The template is the one a successful load took; manual ones are asked for; auto ones are taken before a restore replaces a database.
export type BackupKind = "template" | "manual" | "auto";
